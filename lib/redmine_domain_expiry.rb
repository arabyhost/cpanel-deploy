# frozen_string_literal: true

# Domain names, the day each one expires, and an issue before that day.
module RedmineDomainExpiry
  # How long before the day to open the issue. 0 opens none.
  def self.days_before
    (Setting.plugin_redmine_domain_expiry || {})['days_before'].to_i.clamp(0, 365)
  end

  # "3 days". Redmine knows one and many; Arabic has six forms.
  def self.counted(key, count)
    form =
      if ::I18n.locale.to_s != 'ar'
        count.zero? && ::I18n.exists?("#{key}.zero") ? 'zero' : (count == 1 ? 'one' : 'other')
      elsif count < 3
        %w[zero one two][count]
      else
        { 3..10 => 'few', 11..99 => 'many' }.find {|range, _| range.cover?(count % 100)}&.last || 'other'
      end
    ::I18n.t("#{key}.#{form}", count: count)
  end
end
