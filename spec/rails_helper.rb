ENV["RAILS_ENV"] ||= "test"

# Boot Rails *before* requiring spec_helper — otherwise stimulus_tables.rb
# loads under no-Rails and its `require "stimulus_tables/engine"` is skipped.
require_relative "dummy/config/environment"
require_relative "spec_helper"

# Force-load the engine for tests. The conditional in stimulus_tables.rb
# (`require "stimulus_tables/engine" if defined?(Rails)`) is for downstream
# Rails apps; here we want it loaded unconditionally.
require "stimulus_tables/engine"

require "capybara/rspec"

# `ActionController::Base.renderer` uses `ActionController::Base.view_paths`,
# which doesn't automatically pick up engine view paths in this minimal boot.
# Register the engine's `app/views` explicitly so partials resolve.
ActionController::Base.prepend_view_path(StimulusTables::Engine.root.join("app/views").to_s)

# Test fixtures (e.g. spec/dummy/views/stimulus_tables/_test_status.html.erb)
# referenced by integration specs that exercise the column.partial wiring.
ActionController::Base.prepend_view_path(File.expand_path("dummy/views", __dir__))

# The engine initializer registers helpers via `ActiveSupport.on_load(:action_controller)`,
# but in this minimal test boot the hook fires before our manual ActionController::Base
# touches above — and the renderer's view context is built without them. Add explicitly.
ActionController::Base.helper StimulusTables::ViewHelpers

# Helper for rendering engine partials without booting a controller stack.
# Wraps the rendered HTML in a Capybara::Node::Simple so view specs can use
# `have_selector` / `have_css` matchers naturally.
module RenderingHelpers
  def render_partial(partial, **locals)
    html = ActionController::Base.renderer.render(partial: partial, locals: locals)
    Capybara.string(html)
  end
end

RSpec.configure do |config|
  config.include RenderingHelpers, type: :view
end
