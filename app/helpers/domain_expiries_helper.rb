# frozen_string_literal: true

module DomainExpiriesHelper
  # What stands under a domain's name: the trouble it is in, or why there is no date.
  def domain_expiry_remark(domain)
    if domain.trouble.present?
      content_tag(:strong, l("text_domain_expiry_trouble_#{domain.trouble}"), style: 'color: #c22;')
    elsif domain.read_at.nil?
      l(:text_domain_expiry_note_reading)
    elsif domain.by_hand
      l(:text_domain_expiry_note_by_hand)
    elsif domain.note.present?
      l("text_domain_expiry_note_#{domain.note}")
    end
  end

  def domain_expiry_days(domain)
    days = domain.days_left
    return if days.nil?

    text = RedmineDomainExpiry.counted(days.negative? ? 'text_domain_expiry_ago' : 'text_domain_expiry_days', days.abs)
    days <= [RedmineDomainExpiry.days_before, 7].max ? content_tag(:strong, text, style: 'color: #c22;') : text
  end

  def domain_expiry_people(project, chosen)
    people = project.assignable_users.grep(User)
    options_for_select([['', '']] + people.map {|user| [user.name, user.id]}, chosen&.id)
  end
end
