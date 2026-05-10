require "rails_helper"

RSpec.describe "rendering stimulus_tables/_grid.html.erb — virtualized mode", type: :view do
  let(:order_class) { Struct.new(:id, :name, keyword_init: true) }
  let(:rows) do
    [
      order_class.new(id: 1, name: "Acme Corp"),
      order_class.new(id: 2, name: "Beta Industries"),
    ]
  end
  let(:columns) { [StimulusTables::Column.new(:name)] }

  subject(:html) { render_partial("stimulus_tables/grid", grid: grid) }

  describe "default (non-virtualized) mode" do
    let(:grid) { StimulusTables::Grid.new(rows: rows, columns: columns, url: "/orders") }

    it "renders rows directly under .st-grid__rows" do
      expect(html).to have_selector('div.st-grid__rows[role="rowgroup"]')
      expect(html).to have_selector('div.st-grid__rows [role="row"]', count: 2)
    end

    it "does not render a viewport wrapper" do
      expect(html).not_to have_selector('div.st-grid__viewport')
    end

    it "does not render a spacer" do
      expect(html).not_to have_selector('div.st-grid__spacer')
    end

    it "leaves the grid-window data targets off the rows layer" do
      rows_layer = html.find('div.st-grid__rows')
      expect(rows_layer[:"data-grid-window-target"]).to be_nil
    end
  end

  describe "virtualized mode" do
    let(:grid) do
      StimulusTables::Grid.new(
        rows: rows,
        columns: columns,
        url: "/orders",
        total: 48_312,
        row_height: 44,
        virtualized: true,
      )
    end

    it "renders a .st-grid__viewport with the viewport target" do
      expect(html).to have_selector('div.st-grid__viewport[data-grid-window-target="viewport"]')
    end

    it "wires the scroll action on the viewport" do
      viewport = html.find('div.st-grid__viewport')
      expect(viewport[:"data-action"].to_s).to include("scroll->grid-window#onScroll")
    end

    it "renders a .st-grid__spacer with computed height = total × row_height" do
      spacer = html.find('div.st-grid__spacer')
      expect(spacer[:style].to_s).to include("height: #{48_312 * 44}px")
    end

    it "marks the spacer aria-hidden (visual-only sizer)" do
      spacer = html.find('div.st-grid__spacer')
      expect(spacer[:"aria-hidden"]).to eq("true")
    end

    it "wires the spacer target" do
      expect(html).to have_selector('div.st-grid__spacer[data-grid-window-target="spacer"]')
    end

    it "renders an empty .st-grid__rows wired as the rows target" do
      rows_layer = html.find('div.st-grid__rows[data-grid-window-target="rows"]')
      expect(rows_layer).to have_selector('[role="row"]', count: 0)
    end

    it "does NOT iterate grid.rows in virtualized mode" do
      # Even though grid.rows has entries, the virtualized partial leaves the
      # rows layer empty — the grid-window controller fetches the first window.
      expect(html).not_to have_selector('[data-grid-row-index]')
    end

    it "nests the rows layer inside the viewport" do
      viewport = html.find('div.st-grid__viewport')
      expect(viewport).to have_selector('div.st-grid__rows[data-grid-window-target="rows"]')
      expect(viewport).to have_selector('div.st-grid__spacer')
    end

    it "preserves the rowgroup ARIA role on the rows layer" do
      expect(html).to have_selector('div.st-grid__rows[role="rowgroup"][data-grid-window-target="rows"]')
    end
  end

  describe "viewport_height" do
    it "applies the default of 480px when not specified" do
      grid = StimulusTables::Grid.new(
        rows: rows, columns: columns, url: "/orders",
        total: 100, virtualized: true,
      )
      html = render_partial("stimulus_tables/grid", grid: grid)
      viewport = html.find('div.st-grid__viewport')
      expect(viewport[:style].to_s).to include("height: 480px")
    end

    it "applies a custom viewport_height as inline style on the viewport" do
      grid = StimulusTables::Grid.new(
        rows: rows, columns: columns, url: "/orders",
        total: 100, virtualized: true, viewport_height: 720,
      )
      html = render_partial("stimulus_tables/grid", grid: grid)
      viewport = html.find('div.st-grid__viewport')
      expect(viewport[:style].to_s).to include("height: 720px")
    end
  end
end
