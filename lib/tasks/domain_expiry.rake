# frozen_string_literal: true

namespace :redmine do
  desc 'Read the expiry dates of the domains in every project, and open an issue for the ones that expire soon. Run it once a day.'
  task domain_expiry: :environment do
    registry = RedmineDomainExpiry::Registry.new
    read = opened = failed = 0

    # The emails about a new issue leave before the task ends.
    Mailer.with_synched_deliveries do
      DomainExpiry.watched.includes(:project).find_each do |domain|
        if domain.due_for_reading?
          domain.read(registry)
          read += 1
          sleep 0.3
        end
        opened += 1 if domain.open_issue
      rescue StandardError => e
        failed += 1
        warn "#{domain.name}: #{e.message}"
      end
    end

    puts "Domains read: #{read}, issues opened: #{opened}, failed: #{failed}"
  end
end
