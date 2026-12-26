# frozen_string_literal: true

# One domain name of a project.
class DomainExpiry < ApplicationRecord
  include Redmine::I18n

  belongs_to :project
  belongs_to :author, class_name: 'User', optional: true
  belongs_to :assigned_to, class_name: 'User', optional: true
  belongs_to :issue, optional: true

  validates :name, presence: true, uniqueness: { scope: :project_id, case_sensitive: false }, length: { maximum: 253 }

  scope :watched, -> { joins(:project).where(projects: { status: Project::STATUS_ACTIVE }).merge(Project.has_module(:domain_expiry)) }
  scope :next_first, -> { order(Arel.sql('CASE WHEN expires_on IS NULL THEN 1 ELSE 0 END'), :expires_on, :name) }

  # A date more than 90 days away is read again once a week, a nearer one once a day.
  def due_for_reading?
    return true if read_at.nil? || note == 'unreachable'

    wait = days_left && days_left > 90 ? 7.days : 1.day
    read_at < wait.ago + 2.hours
  end

  def days_left
    (expires_on - Time.now.utc.to_date).to_i if expires_on
  end

  def readable_name
    RedmineDomainExpiry::Names.readable(name)
  end

  # What a registry that does not answer said before stays.
  def read(registry)
    answer = registry.read(name)
    self.read_at = Time.current
    self.note = answer.note

    if answer.expires_on
      assign_attributes(expires_on: answer.expires_on, by_hand: false, registrar: answer.registrar, trouble: answer.trouble)
    elsif answer.note != 'unreachable'
      assign_attributes(registrar: answer.registrar, trouble: answer.trouble)
      self.expires_on = nil unless by_hand
    end

    say_renewed if expires_on_changed? && warned_for && expires_on && expires_on > warned_for
    save!
  end

  # Opens one issue for each coming expiry. Returns the issue, or nil when none is needed.
  def open_issue
    days = RedmineDomainExpiry.days_before
    return if days.zero? || days_left.nil? || days_left > days || warned_for == expires_on

    issue = in_default_language {new_issue}
    issue.save!
    update!(issue: issue, warned_for: expires_on)
    issue
  end

  private

  def new_issue
    lines = [l(:text_domain_expiry_issue, name: readable_name, date: format_date(expires_on)),
             (l(:text_domain_expiry_issue_registrar, name: registrar.delete_suffix('.')) if registrar.present?),
             l(:text_domain_expiry_issue_after)]
    issue = Issue.new(project: project, author: author || User.anonymous, due_date: expires_on)
    issue.tracker = project.trackers.first
    issue.subject = l(:text_domain_expiry_issue_subject, name: readable_name, date: format_date(expires_on)).truncate(255)
    issue.description = lines.compact.join("\n\n")
    issue.assigned_to = assigned_to if assigned_to && issue.assignable_users.include?(assigned_to)
    issue
  end

  # Registries of .com and others add a year by themselves on the day a domain expires, and take it back when nobody
  # pays. So a later date is only called a renewal when it appears before that day.
  def say_renewed
    return if issue.nil? || issue.closed?

    text = warned_for > Time.now.utc.to_date ? :text_domain_expiry_renewed : :text_domain_expiry_year_added
    in_default_language do
      issue.init_journal(author || User.anonymous, l(text, name: readable_name, date: format_date(expires_on)))
    end
    issue.save
  end

  def in_default_language
    before = ::I18n.locale
    set_language_if_valid(Setting.default_language)
    yield
  ensure
    ::I18n.locale = before
  end
end
