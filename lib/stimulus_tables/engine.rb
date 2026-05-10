require "rails/engine"
require "stimulus_tables/view_helpers"

module StimulusTables
  # Rails Engine — ships ERB partials and the `grid_for` view helper.
  # Helpers are *not* isolated: `grid_for` should be callable from any view.
  class Engine < ::Rails::Engine
    initializer "stimulus_tables.view_helpers" do
      # `helper` (not `include`) is what `ActionController::Base.view_context_class`
      # picks up, so the renderer used by tests and Rails apps both see our methods.
      ActiveSupport.on_load(:action_controller) do
        helper StimulusTables::ViewHelpers
      end
    end
  end
end
