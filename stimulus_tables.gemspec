require_relative "lib/stimulus_tables/version"

Gem::Specification.new do |spec|
  spec.name        = "stimulus_tables"
  spec.version     = StimulusTables::VERSION
  spec.authors     = ["Mark Hunt"]
  spec.email       = ["mark.anthony.hunt@gmail.com"]

  spec.summary     = "Hotwire-native data grid for Rails."
  spec.description = "A Stimulus + Turbo data grid library that gives Rails apps a " \
                     "virtual-scrolling, server-driven grid without React. Inspired by " \
                     "AG-Grid Community, but Hotwire to its bones."
  spec.homepage    = "https://github.com/markhunt/stimulus-tables"
  spec.license     = "MIT"
  spec.required_ruby_version = ">= 3.1"

  spec.metadata["rubygems_mfa_required"] = "true"
  spec.metadata["homepage_uri"] = spec.homepage
  spec.metadata["source_code_uri"] = spec.homepage
  spec.metadata["changelog_uri"] = "#{spec.homepage}/blob/main/CHANGELOG.md"

  spec.files = Dir["lib/**/*", "app/**/*", "MIT-LICENSE", "README.md", "CHANGELOG.md"]
  spec.require_paths = ["lib"]

  spec.add_dependency "rails", ">= 7.1"
  spec.add_dependency "csv", "~> 3.3"

  spec.add_development_dependency "rspec", "~> 3.13"
  spec.add_development_dependency "rake", ">= 13.0"
  spec.add_development_dependency "rubocop-rails-omakase"
  spec.add_development_dependency "capybara", "~> 3.40"
end
