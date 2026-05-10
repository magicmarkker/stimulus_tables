// @stimulus-tables/core — public entry.
//
// Usage:
//   import { Application } from "@hotwired/stimulus"
//   import { registerStimulusTables } from "@stimulus-tables/core"
//
//   const application = Application.start()
//   registerStimulusTables(application)
//
// Or register selectively:
//   import { GridController } from "@stimulus-tables/core"
//   application.register("grid", GridController)

import GridController          from "./controllers/grid_controller.js"
import GridHeaderController    from "./controllers/grid_header_controller.js"
import GridWindowController    from "./controllers/grid_window_controller.js"
import GridCellEditController  from "./controllers/grid_cell_edit_controller.js"
import GridSelectionController from "./controllers/grid_selection_controller.js"
import GridResizeController    from "./controllers/grid_resize_controller.js"
import GridReorderController   from "./controllers/grid_reorder_controller.js"
import GridKeyboardController  from "./controllers/grid_keyboard_controller.js"
import GridChooserController   from "./controllers/grid_chooser_controller.js"

export {
  GridController,
  GridHeaderController,
  GridWindowController,
  GridCellEditController,
  GridSelectionController,
  GridResizeController,
  GridReorderController,
  GridKeyboardController,
  GridChooserController,
}

// Registers every stimulus-tables controller with the given Stimulus
// Application. Idempotent — calling twice is a no-op for already-registered
// identifiers.
export function registerStimulusTables(application) {
  application.register("grid",           GridController)
  application.register("grid-header",    GridHeaderController)
  application.register("grid-window",    GridWindowController)
  application.register("grid-cell-edit", GridCellEditController)
  application.register("grid-selection", GridSelectionController)
  application.register("grid-resize",    GridResizeController)
  application.register("grid-reorder",   GridReorderController)
  application.register("grid-keyboard",  GridKeyboardController)
  application.register("grid-chooser",   GridChooserController)
}
