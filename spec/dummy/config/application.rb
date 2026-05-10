require "rails"
require "action_controller/railtie"
require "action_view/railtie"

require "stimulus_tables"

module Dummy
  # Minimal Rails app used by the integration specs to render the engine's
  # view partials. We don't define routes, controllers, or models — only
  # enough Rails to load `app/views/stimulus_tables/*` and the helper module.
  class Application < Rails::Application
    config.root             = File.expand_path("..", __dir__)
    config.eager_load       = false
    config.secret_key_base  = "test"
    config.consider_all_requests_local = true

    # Tighten boot — we don't need session, cookies, or flash for partial rendering.
    config.session_store :disabled
  end
end
