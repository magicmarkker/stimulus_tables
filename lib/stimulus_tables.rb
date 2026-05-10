require_relative "stimulus_tables/version"

# Hotwire-native data grid for Rails.
#
# Public surface (target — built incrementally):
#   StimulusTables::Column   — column definition value object
#   StimulusTables::Builder  — DSL collected by `grid_for`
#   StimulusTables::Query    — sort/filter/search param parser
#   StimulusTables.helpers   — `grid_for` view helper
module StimulusTables
  Error = Class.new(StandardError)

  autoload :Column,            "stimulus_tables/column"
  autoload :Builder,           "stimulus_tables/builder"
  autoload :Grid,              "stimulus_tables/grid"
  autoload :Query,             "stimulus_tables/query"
  autoload :ControllerHelpers, "stimulus_tables/controller_helpers"
  autoload :CsvExport,         "stimulus_tables/csv_export"
end

require "stimulus_tables/engine" if defined?(Rails)
