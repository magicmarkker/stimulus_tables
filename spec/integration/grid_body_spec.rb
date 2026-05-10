require "rails_helper"

RSpec.describe "rendering stimulus_tables/_grid.html.erb — body", type: :view do
  let(:order_class) { Struct.new(:id, :name, :total, keyword_init: true) }
  let(:rows) do
    [
      order_class.new(id: 1, name: "Acme Corp",       total: 1240.50),
      order_class.new(id: 2, name: "Beta Industries", total: 382.00),
    ]
  end
  let(:columns) do
    [
      StimulusTables::Column.new(:id,    width: 70),
      StimulusTables::Column.new(:name),
      StimulusTables::Column.new(:total, align: :right, format: :money),
    ]
  end
  let(:grid) { StimulusTables::Grid.new(rows: rows, columns: columns, url: "/orders") }

  subject(:html) { render_partial("stimulus_tables/grid", grid: grid) }

  describe "structure" do
    it "renders rows in their own rowgroup, separate from the header" do
      expect(html).to have_selector('div.st-grid__rows[role="rowgroup"]', count: 1)
    end

    it "renders one row per data row" do
      expect(html).to have_selector('div.st-grid__rows [role="row"]', count: 2)
    end

    it "tags each row with a 0-based data-grid-row-index" do
      expect(html).to have_selector('[data-grid-row-index="0"]')
      expect(html).to have_selector('[data-grid-row-index="1"]')
    end

    it "tags each row with the row's id when present" do
      expect(html).to have_selector('[data-grid-row-id="1"]')
      expect(html).to have_selector('[data-grid-row-id="2"]')
    end
  end

  describe "cells" do
    let(:first_row) { html.find('[data-grid-row-index="0"]') }

    it "renders a gridcell per column per row" do
      expect(html).to have_selector('[role="gridcell"]', count: 6)
    end

    it "tags cells with data-grid-column" do
      expect(first_row).to have_selector('[data-grid-column="id"]')
      expect(first_row).to have_selector('[data-grid-column="name"]')
      expect(first_row).to have_selector('[data-grid-column="total"]')
    end

    it "applies the per-column CSS class to cells" do
      expect(first_row).to have_selector('[role="gridcell"].col-name', text: "Acme Corp")
    end

    it "applies width as inline style when set" do
      cell = first_row.find('[data-grid-column="id"]')
      expect(cell[:style].to_s).to include("70px")
    end

    it "extracts the cell value via column.value_for" do
      expect(html.find('[data-grid-row-index="0"] [data-grid-column="name"]')).to have_text("Acme Corp")
      expect(html.find('[data-grid-row-index="1"] [data-grid-column="name"]')).to have_text("Beta Industries")
    end
  end

  describe "format: :money" do
    it "renders via number_to_currency" do
      cell = html.find('[data-grid-row-index="0"] [data-grid-column="total"]')
      expect(cell).to have_text("$1,240.50")
    end
  end

  describe "format: :date" do
    let(:row_class) { Struct.new(:placed_on, keyword_init: true) }
    let(:rows) { [row_class.new(placed_on: Date.new(2026, 5, 9))] }
    let(:columns) { [StimulusTables::Column.new(:placed_on, format: :date)] }

    it "renders dates as 'Mon D, YYYY'" do
      cell = html.find('[data-grid-row-index="0"] [data-grid-column="placed_on"]')
      expect(cell).to have_text("May 9, 2026")
    end
  end

  describe "format: :datetime" do
    let(:row_class) { Struct.new(:placed_at, keyword_init: true) }
    let(:rows) { [row_class.new(placed_at: Time.new(2026, 5, 9, 14, 32, 0))] }
    let(:columns) { [StimulusTables::Column.new(:placed_at, format: :datetime)] }

    it "renders datetimes as 'Mon D, YYYY · HH:MM'" do
      cell = html.find('[data-grid-row-index="0"] [data-grid-column="placed_at"]')
      expect(cell).to have_text("May 9, 2026 · 14:32")
    end
  end

  describe "format: :percent" do
    let(:row_class) { Struct.new(:rate, keyword_init: true) }
    let(:rows) { [row_class.new(rate: 12.5)] }
    let(:columns) { [StimulusTables::Column.new(:rate, format: :percent)] }

    it "renders numbers as 'N.N%' via number_to_percentage" do
      cell = html.find('[data-grid-row-index="0"] [data-grid-column="rate"]')
      expect(cell).to have_text("12.5%")
    end
  end

  describe "rows that don't expose #id" do
    let(:rows) { [Struct.new(:name).new("Acme")] }
    let(:columns) { [StimulusTables::Column.new(:name)] }

    it "still renders with data-grid-row-index" do
      expect(html).to have_selector('[data-grid-row-index="0"]')
    end

    it "omits data-grid-row-id when the row doesn't respond to #id" do
      row = html.find('[data-grid-row-index="0"]')
      expect(row[:"data-grid-row-id"]).to be_nil
    end
  end

  describe "editable cells" do
    let(:columns) do
      [
        StimulusTables::Column.new(:id),
        StimulusTables::Column.new(:name,
                                    editable: true,
                                    cell_edit_url: ->(r) { "/orders/#{r.id}" }),
        StimulusTables::Column.new(:total),
      ]
    end

    let(:editable_cell) do
      html.find('[data-grid-row-index="0"] [data-grid-column="name"]')
    end

    it "wires data-controller=grid-cell-edit on editable cells" do
      expect(editable_cell[:"data-controller"]).to eq("grid-cell-edit")
    end

    it "wires data-action=dblclick->grid-cell-edit#start" do
      expect(editable_cell[:"data-action"]).to eq("dblclick->grid-cell-edit#start")
    end

    it "passes the row URL through the cell_edit_url Proc" do
      expect(editable_cell[:"data-grid-cell-edit-url-value"]).to eq("/orders/1")
    end

    it "wires the field value to the column name" do
      expect(editable_cell[:"data-grid-cell-edit-field-value"]).to eq("name")
    end

    it "stamps the original value as a string for the editor to restore on cancel" do
      expect(editable_cell[:"data-grid-cell-edit-original-value-value"]).to eq("Acme Corp")
    end

    it "leaves non-editable cells without grid-cell-edit data attrs" do
      cell = html.find('[data-grid-row-index="0"] [data-grid-column="id"]')
      expect(cell[:"data-controller"]).to be_nil
      expect(cell[:"data-action"]).to be_nil
    end
  end

  describe "custom partial renderers" do
    # spec/dummy/views/stimulus_tables/_test_status.html.erb is registered as
    # a view path in spec/rails_helper.rb.
    let(:columns) do
      [StimulusTables::Column.new(:name, partial: "stimulus_tables/test_status")]
    end

    it "renders the partial output in the cell" do
      cell = html.find('[data-grid-row-index="0"] [data-grid-column="name"]')
      expect(cell).to have_selector("span.test-status", text: "ACME CORP")
    end

    it "passes row, column, and value as locals to the partial" do
      span = html.find('[data-grid-row-index="0"] [data-grid-column="name"] span.test-status')
      expect(span[:"data-row-id"]).to eq("1")
      expect(span[:"data-column"]).to eq("name")
    end
  end

  describe "custom component renderers" do
    # Define a tiny component class with the render_in interface Rails calls
    # when you `render(some_object)`. ViewComponent isn't required.
    let(:component_class) do
      Class.new do
        def initialize(row:, column:)
          @row, @column = row, column
        end

        def render_in(view_context)
          view_context.tag.span(@row.public_send(@column.name).upcase, class: "fake-badge")
        end
      end
    end

    let(:columns) do
      [StimulusTables::Column.new(:name, component: component_class)]
    end

    it "renders the component output in the cell" do
      cell = html.find('[data-grid-row-index="0"] [data-grid-column="name"]')
      expect(cell).to have_selector("span.fake-badge", text: "ACME CORP")
    end

    it "prefers component over partial when both are set" do
      both_columns = [
        StimulusTables::Column.new(:name,
                                    component: component_class,
                                    partial: "stimulus_tables/test_status"),
      ]
      grid = StimulusTables::Grid.new(rows: rows, columns: both_columns, url: "/orders")
      output = render_partial("stimulus_tables/grid", grid: grid)

      expect(output).to have_selector("span.fake-badge")
      expect(output).not_to have_selector("span.test-status")
    end
  end

  describe "css class hooks" do
    it "applies st-grid__cell--editable to editable cells" do
      columns = [StimulusTables::Column.new(:name, editable: true)]
      grid = StimulusTables::Grid.new(rows: rows, columns: columns, url: "/orders")
      output = render_partial("stimulus_tables/grid", grid: grid)

      cell = output.find('[data-grid-row-index="0"] [data-grid-column="name"]')
      expect(cell[:class]).to include("st-grid__cell--editable")
    end

    it "does not apply st-grid__cell--editable to non-editable cells" do
      cell = html.find('[data-grid-row-index="0"] [data-grid-column="name"]')
      expect(cell[:class].to_s).not_to include("st-grid__cell--editable")
    end

    it "applies st-grid__cell--number to align: :right cells" do
      cell = html.find('[data-grid-row-index="0"] [data-grid-column="total"]')
      expect(cell[:class]).to include("st-grid__cell--number")
    end

    it "does not apply st-grid__cell--number to non-numeric cells" do
      cell = html.find('[data-grid-row-index="0"] [data-grid-column="name"]')
      expect(cell[:class].to_s).not_to include("st-grid__cell--number")
    end
  end
end
