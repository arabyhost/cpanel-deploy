# frozen_string_literal: true

Redmine::Plugin.register :redmine_domain_expiry do
  name 'Domain expiry'
  author 'ArabyHost'
  author_url 'https://arabyhost.com/en/'
  description 'A list of domain names in each project, with the day each one expires, read from its own registry, and an issue opened before that day.'
  version '1.0.0'
  url 'https://arabyhost.com/en/guides/domain-expiry-monitoring/#in-redmine'

  requires_redmine version_or_higher: '6.0.0'

  project_module :domain_expiry do
    permission :view_domain_expiries, { domain_expiries: %i[index] }, read: true
    permission :manage_domain_expiries, { domain_expiries: %i[create edit update read destroy] }, require: :member
  end

  menu :project_menu, :domain_expiries, { controller: 'domain_expiries', action: 'index' },
       caption: :label_domain_expiry_plural, after: :issues, param: :project_id

  settings default: { 'days_before' => '30' }, partial: 'settings/domain_expiry'
end

Project.has_many :domain_expiries, dependent: :delete_all unless Project.reflect_on_association(:domain_expiries)
