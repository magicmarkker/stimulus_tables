Rails.application.config.assets.version = "1.0"

# Make the parent gem's bundled CSS visible to Propshaft. The gem ships
# stimulus_tables.css under app/assets/stylesheets via its gemspec — but the
# demo also references the source CSS directly so live edits round-trip.
Rails.application.config.assets.paths << Rails.root.join("..", "..", "src", "stylesheets").expand_path
