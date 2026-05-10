# Importmap pinning. Rails 8 default — importmap-rails serves these paths
# from app/javascript/ via Propshaft.
pin "application", preload: true
pin "@hotwired/turbo-rails", to: "turbo.min.js", preload: true
pin "@hotwired/stimulus", to: "stimulus.min.js", preload: true
pin "@hotwired/stimulus-loading", to: "stimulus-loading.js", preload: true

# stimulus-tables — `stimulus_tables.js` is a re-export shim in app/javascript/
# that imports each controller via the importmap pins below. Controllers
# themselves were copied from the parent gem's src/controllers/.
pin "@stimulus-tables/core", to: "stimulus_tables.js", preload: true
pin_all_from "app/javascript/stimulus_tables/controllers", under: "stimulus_tables/controllers"
