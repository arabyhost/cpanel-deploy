# The people and the project of the trial. Run with "rails runner".
Setting.rest_api_enabled = '1'
Setting.host_name = 'redmine.example.com'
Setting.protocol = 'https'
Setting.default_language = 'en'
Setting.date_format = '%Y-%m-%d'

admin = User.find_by_login('admin')
admin.password = admin.password_confirmation = 'trial-of-the-plugin'
admin.must_change_passwd = false
admin.language = 'en'
admin.save!

manager = Role.create!(name: 'Trial manager', issues_visibility: 'all', assignable: true,
                       permissions: %i[view_issues add_issues edit_issues view_domain_expiries manage_domain_expiries])
reader = Role.create!(name: 'Trial reader', issues_visibility: 'all', assignable: false, permissions: %i[view_issues view_domain_expiries])
website = Project.create!(name: 'Websites', identifier: 'websites', enabled_module_names: %w[issue_tracking domain_expiry], trackers: Tracker.all)
Project.create!(name: 'Other', identifier: 'other', enabled_module_names: %w[issue_tracking], trackers: Tracker.all)

{ 'sara' => ['fr', reader], 'omar' => ['ar', manager], 'nour' => ['en', manager] }.each do |login, (language, role)|
  user = User.new(firstname: login.capitalize, lastname: 'Trial', mail: "#{login}@example.com", language: language, mail_notification: 'all')
  user.login = login
  user.password = user.password_confirmation = 'trial-of-the-plugin'
  user.save!
  Member.create!(project: website, user: user, roles: [role])
end

puts "IDS #{User.where(login: %w[admin sara omar nour]).to_h {|user| [user.login, user.id]}.to_json}"
