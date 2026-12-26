# frozen_string_literal: true

class CreateDomainExpiries < ActiveRecord::Migration[7.0]
  def change
    create_table :domain_expiries do |t|
      t.integer :project_id, null: false
      t.integer :author_id, null: false
      t.integer :assigned_to_id
      t.string :name, null: false
      t.date :expires_on
      t.boolean :by_hand, null: false, default: false
      t.string :registrar, null: false, default: ''
      t.string :trouble, null: false, default: ''
      t.string :note, null: false, default: ''
      t.datetime :read_at
      # The issue opened for the coming expiry, and the day it was opened for.
      t.integer :issue_id
      t.date :warned_for
      t.timestamps
    end
    add_index :domain_expiries, %i[project_id name], unique: true
  end
end
