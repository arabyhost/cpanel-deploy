# frozen_string_literal: true

# The "Domains" tab of a project.
class DomainExpiriesController < ApplicationController
  menu_item :domain_expiries

  before_action :find_project_by_project_id
  before_action :authorize
  before_action :find_domain, only: %i[edit update destroy]

  MOST_AT_ONCE = 200

  def index
    @domains = @project.domain_expiries.includes(:assigned_to, issue: :status).next_first
  end

  def create
    names = RedmineDomainExpiry::Names.all(params[:names]).first(MOST_AT_ONCE)
    person = assignable(params[:assigned_to_id])
    added = names.map {|name| @project.domain_expiries.create(name: name, author: User.current, assigned_to: person)}.select(&:persisted?)

    if added.any?
      DomainExpiryJob.perform_later(added.map(&:id))
      flash[:notice] = RedmineDomainExpiry.counted('notice_domain_expiry_added', added.size)
    else
      flash[:error] = l(names.any? ? :error_domain_expiry_there_already : :error_domain_expiry_no_name)
    end
    redirect_to project_domain_expiries_path(@project)
  end

  def edit; end

  def update
    @domain.assigned_to = assignable(params[:assigned_to_id])
    write_date if @domain.by_hand || @domain.expires_on.nil?
    @domain.save!
    flash[:notice] = l(:notice_successful_update)
    redirect_to project_domain_expiries_path(@project)
  end

  # Reads them all again now.
  def read
    DomainExpiryJob.perform_later(@project.domain_expiries.ids)
    flash[:notice] = l(:notice_domain_expiry_reading)
    redirect_to project_domain_expiries_path(@project)
  end

  def destroy
    @domain.destroy
    flash[:notice] = l(:notice_successful_delete)
    redirect_to project_domain_expiries_path(@project)
  end

  private

  def find_domain
    @domain = @project.domain_expiries.find(params[:id])
  rescue ActiveRecord::RecordNotFound
    render_404
  end

  def assignable(id)
    @project.assignable_users.detect {|user| user.is_a?(User) && user.id == id.to_i}
  end

  # For the registries that publish no dates.
  def write_date
    date = params[:expires_on].presence&.to_date
    @domain.assign_attributes(expires_on: date, by_hand: date.present?)
  rescue Date::Error
    nil
  end
end
