# frozen_string_literal: true

# Reads the dates of the domains just added, so that the page does not wait for the registries.
class DomainExpiryJob < ApplicationJob
  queue_as :default

  def perform(ids)
    registry = RedmineDomainExpiry::Registry.new
    DomainExpiry.where(id: ids).order(:id).each {|domain| domain.read(registry)}
  end
end
