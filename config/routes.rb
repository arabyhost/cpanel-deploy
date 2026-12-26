# frozen_string_literal: true

Rails.application.routes.draw do
  resources :projects, only: [] do
    resources :domain_expiries, path: 'domains', only: %i[index create edit update destroy] do
      post :read, on: :collection
    end
  end
end
