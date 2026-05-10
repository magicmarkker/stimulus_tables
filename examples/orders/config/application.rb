require_relative "boot"

# Cherry-pick the Rails frameworks the demo actually uses. Skipping
# action_cable / mailer / mailbox / text / job to keep boot fast.
require "rails"
require "active_model/railtie"
require "active_record/railtie"
require "action_controller/railtie"
require "action_view/railtie"
require "active_job/railtie"
require "rails/test_unit/railtie"
require "propshaft"
require "importmap-rails"
require "turbo-rails"
require "stimulus-rails"

require "stimulus_tables"

Bundler.require(*Rails.groups)

module OrdersDemo
  class Application < Rails::Application
    config.load_defaults 8.0

    # Demo app — autoloading respects Rails 8 zeitwerk defaults.
    config.eager_load = false

    # Skip generators for unused frameworks; quiets boot warnings.
    config.generators.system_tests = nil

    # In-memory secret_key_base — fine for a localhost demo.
    config.secret_key_base = ENV.fetch("SECRET_KEY_BASE", "demo-key-not-secret")

    config.hosts.clear
  end
end
