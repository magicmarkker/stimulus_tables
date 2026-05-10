// Re-export shim for stimulus-tables. Mirrors src/index.js from the parent
// gem, but uses importmap-pinned paths (`stimulus_tables/controllers/...`)
// so the browser can resolve them through Rails' /assets/ pipeline.
//
// If you re-pull controllers from the parent gem (via `bin/sync-controllers`
// or by hand), the public surface here doesn't change.
import GridController          from "stimulus_tables/controllers/grid_controller"
import GridHeaderController    from "stimulus_tables/controllers/grid_header_controller"
import GridWindowController    from "stimulus_tables/controllers/grid_window_controller"
import GridCellEditController  from "stimulus_tables/controllers/grid_cell_edit_controller"
import GridSelectionController from "stimulus_tables/controllers/grid_selection_controller"
import GridResizeController    from "stimulus_tables/controllers/grid_resize_controller"
import GridReorderController   from "stimulus_tables/controllers/grid_reorder_controller"
import GridKeyboardController  from "stimulus_tables/controllers/grid_keyboard_controller"
import GridChooserController   from "stimulus_tables/controllers/grid_chooser_controller"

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
