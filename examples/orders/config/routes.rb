Rails.application.routes.draw do
  root to: redirect("/orders")

  resources :orders, only: %i[index update] do
    collection do
      post :bulk_destroy
    end
  end
end
