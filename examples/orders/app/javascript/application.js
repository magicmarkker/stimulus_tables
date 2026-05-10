// Demo entry point — boots Turbo, Stimulus, and registers every
// stimulus-tables controller.
import "@hotwired/turbo-rails"
import { Application } from "@hotwired/stimulus"
import { registerStimulusTables } from "@stimulus-tables/core"

const application = Application.start()
window.Stimulus = application
registerStimulusTables(application)
