require "spec_helper"
require "action_view"
require "stimulus_tables/view_helpers"

# Unit tests for the orchestration in `grid_for`. Pure Ruby, no Rails boot.
# Rendering output is covered by spec/integration/grid_*_spec.rb.
RSpec.describe StimulusTables::ViewHelpers do
  describe "#grid_for" do
    # A view-context stand-in: includes the helpers and exposes `render`
    # (which ActionView would normally provide).
    let(:helper_class) do
      Class.new do
        include StimulusTables::ViewHelpers
        def render(**) = nil
      end
    end
    let(:helper) { helper_class.new }

    before do
      allow(helper).to receive(:render).and_return("<rendered>")
    end

    def captured_grid
      args = nil
      expect(helper).to have_received(:render) { |kwargs| args = kwargs }
      args[:locals][:grid]
    end

    it "yields a Builder so columns can be declared in the block" do
      helper.grid_for([], url: "/orders") do |g|
        g.column :name
        g.column :total, align: :right
      end

      expect(captured_grid.columns.map(&:name)).to eq(%i[name total])
      expect(captured_grid.columns[1].align).to eq(:right)
    end

    it "passes top-level options through to the Grid" do
      helper.grid_for([], url: "/orders", row_height: 32, total: 100)

      expect(captured_grid.url).to eq("/orders")
      expect(captured_grid.row_height).to eq(32)
      expect(captured_grid.total).to eq(100)
    end

    it "passes rows through to the Grid" do
      rows = [Object.new, Object.new]
      helper.grid_for(rows, url: "/orders")

      expect(captured_grid.rows).to eq(rows)
    end

    it "renders the stimulus_tables/grid partial" do
      helper.grid_for([], url: "/orders")

      expect(helper).to have_received(:render)
        .with(hash_including(partial: "stimulus_tables/grid"))
    end

    it "returns whatever render returns (an HTML-safe buffer in real views)" do
      expect(helper.grid_for([], url: "/orders")).to eq("<rendered>")
    end

    it "works without a block (no columns declared)" do
      helper.grid_for([], url: "/orders")
      expect(captured_grid.columns).to eq([])
    end
  end

  describe "#format_cell_value" do
    # The helper calls number_to_currency / number_to_percentage from
    # ActionView::Helpers::NumberHelper. Mix it in so we can exercise the
    # case branches as plain Ruby (no Rails view stack).
    let(:helper_class) do
      Class.new do
        include ActionView::Helpers::NumberHelper
        include StimulusTables::ViewHelpers
      end
    end
    let(:helper) { helper_class.new }

    context "nil values" do
      it "returns an empty string regardless of format" do
        expect(helper.format_cell_value(nil, :money)).to eq("")
        expect(helper.format_cell_value(nil, :date)).to eq("")
        expect(helper.format_cell_value(nil, :datetime)).to eq("")
        expect(helper.format_cell_value(nil, :percent)).to eq("")
        expect(helper.format_cell_value(nil, nil)).to eq("")
      end
    end

    context ":money" do
      it "renders via number_to_currency" do
        expect(helper.format_cell_value(1240.50, :money)).to eq("$1,240.50")
      end
    end

    context ":date" do
      it "formats Date as 'Mon D, YYYY'" do
        expect(helper.format_cell_value(Date.new(2026, 5, 9), :date)).to eq("May 9, 2026")
      end

      it "formats Time as 'Mon D, YYYY' (date portion only)" do
        expect(helper.format_cell_value(Time.new(2026, 5, 9, 14, 32, 0), :date)).to eq("May 9, 2026")
      end

      it "falls back to to_s when value doesn't respond to strftime" do
        expect(helper.format_cell_value("not a date", :date)).to eq("not a date")
        expect(helper.format_cell_value(42, :date)).to eq("42")
      end
    end

    context ":datetime" do
      it "formats Time as 'Mon D, YYYY · HH:MM'" do
        expect(helper.format_cell_value(Time.new(2026, 5, 9, 14, 32, 0), :datetime))
          .to eq("May 9, 2026 · 14:32")
      end

      it "falls back to to_s when value doesn't respond to strftime" do
        expect(helper.format_cell_value("not a time", :datetime)).to eq("not a time")
      end
    end

    context ":percent" do
      it "renders via number_to_percentage with 1-decimal precision" do
        expect(helper.format_cell_value(12.5, :percent)).to eq("12.5%")
      end

      it "falls back to to_s when value isn't numeric" do
        expect(helper.format_cell_value("nope", :percent)).to eq("nope")
      end
    end

    context "unknown / nil format" do
      it "returns the raw value when format is nil" do
        expect(helper.format_cell_value("Acme Corp", nil)).to eq("Acme Corp")
      end

      it "returns the raw value for an unrecognised format" do
        expect(helper.format_cell_value("Acme Corp", :something_else)).to eq("Acme Corp")
      end
    end
  end

  describe "#render_filter_input" do
    # render_filter_input returns ActionView SafeBuffer markup. Mix in TagHelper
    # so `tag.input` / `tag.select` / `tag.option` resolve.
    let(:helper_class) do
      Class.new do
        include ActionView::Helpers::TagHelper
        include ActionView::Helpers::CaptureHelper
        include StimulusTables::ViewHelpers
      end
    end
    let(:helper) { helper_class.new }
    let(:grid) do
      StimulusTables::Grid.new(rows: [], columns: [], url: "/orders", filters: filters)
    end
    let(:filters) { {} }

    context "filter: :text" do
      let(:column) { StimulusTables::Column.new(:name, filter: :text) }

      it "renders a text input wired with the grid-header#filter action" do
        html = helper.render_filter_input(column, grid).to_s
        expect(html).to include('type="text"')
        expect(html).to include('class="st-grid__filter-input"')
        expect(html).to include('data-grid-column="name"')
        expect(html).to include('input-&gt;grid-header#filter')
        expect(html).to include('aria-label="Filter Name"')
      end

      it "populates the value from grid.filters" do
        grid_with = StimulusTables::Grid.new(rows: [], columns: [], url: "/orders",
                                              filters: {name: "acme"})
        html = helper.render_filter_input(column, grid_with).to_s
        expect(html).to include('value="acme"')
      end
    end

    context "filter: true (defaults to text)" do
      let(:column) { StimulusTables::Column.new(:name, filter: true) }

      it "renders a text input" do
        html = helper.render_filter_input(column, grid).to_s
        expect(html).to include('type="text"')
        expect(html).to include('data-grid-column="name"')
      end
    end

    context "filter: :number" do
      let(:column) { StimulusTables::Column.new(:total, filter: :number) }

      it "renders a number input" do
        html = helper.render_filter_input(column, grid).to_s
        expect(html).to include('type="number"')
        expect(html).to include('data-grid-column="total"')
      end
    end

    context "filter: :select with array shorthand" do
      let(:column) { StimulusTables::Column.new(:status, filter: {type: :select, options: ["open", "closed"]}) }

      it "renders a select with an empty 'All' option plus the configured options" do
        html = helper.render_filter_input(column, grid).to_s
        expect(html).to include('change-&gt;grid-header#filter')
        expect(html).to include('class="st-grid__filter-select"')
        expect(html).to include('<option value="">All</option>')
        expect(html).to include('<option value="open">open</option>')
        expect(html).to include('<option value="closed">closed</option>')
      end

      it "marks the current filter value as selected" do
        grid_with = StimulusTables::Grid.new(rows: [], columns: [], url: "/orders",
                                              filters: {status: "open"})
        html = helper.render_filter_input(column, grid_with).to_s
        expect(html).to match(/<option value="open"\s+selected/)
      end
    end

    context "filter: :date_range" do
      let(:column) { StimulusTables::Column.new(:placed_on, filter: :date_range) }

      it "renders two date inputs with op=from and op=to" do
        html = helper.render_filter_input(column, grid).to_s
        expect(html).to include('type="date"')
        expect(html).to include('data-grid-filter-op="from"')
        expect(html).to include('data-grid-filter-op="to"')
      end

      it "populates initial values from grid.filters[col][:from]/[:to]" do
        grid_with = StimulusTables::Grid.new(rows: [], columns: [], url: "/orders",
                                              filters: {placed_on: {from: "2026-01-01", to: "2026-12-31"}})
        html = helper.render_filter_input(column, grid_with).to_s
        expect(html).to include('value="2026-01-01"')
        expect(html).to include('value="2026-12-31"')
      end
    end

    context "filter: :number_range" do
      let(:column) { StimulusTables::Column.new(:total, filter: :number_range) }

      it "renders two number inputs with op=gte and op=lte" do
        html = helper.render_filter_input(column, grid).to_s
        expect(html).to include('type="number"')
        expect(html).to include('data-grid-filter-op="gte"')
        expect(html).to include('data-grid-filter-op="lte"')
      end

      it "populates initial values from grid.filters[col][:gte]/[:lte]" do
        grid_with = StimulusTables::Grid.new(rows: [], columns: [], url: "/orders",
                                              filters: {total: {gte: "10", lte: "100"}})
        html = helper.render_filter_input(column, grid_with).to_s
        expect(html).to include('value="10"')
        expect(html).to include('value="100"')
      end
    end
  end

  describe "#cell_data_attrs" do
    let(:helper_class) do
      Class.new do
        include StimulusTables::ViewHelpers
        # Stand-in for ActionView's polymorphic_path. The integration specs
        # exercise the real fallback path; here we just need a method that
        # exists on the helper for the rescue branch to be reachable.
        def polymorphic_path(_row) = raise NoMethodError, "no route"
      end
    end
    let(:helper) { helper_class.new }
    let(:row)    { Struct.new(:id, :name).new(7, "Acme") }

    it "always includes data-grid-column with the column name" do
      column = StimulusTables::Column.new(:name)
      attrs  = helper.cell_data_attrs(column, row)
      expect(attrs[:grid_column]).to eq(:name)
    end

    it "omits cell-edit attrs when the column is not editable" do
      column = StimulusTables::Column.new(:name)
      attrs  = helper.cell_data_attrs(column, row)
      expect(attrs).not_to have_key(:controller)
      expect(attrs).not_to have_key(:action)
    end

    it "adds grid-cell-edit wiring for editable columns with a cell_edit_url Proc" do
      column = StimulusTables::Column.new(:name,
                                           editable: true,
                                           cell_edit_url: ->(r) { "/orders/#{r.id}" })
      attrs = helper.cell_data_attrs(column, row)

      expect(attrs[:controller]).to eq("grid-cell-edit")
      expect(attrs[:action]).to eq("dblclick->grid-cell-edit#start")
      expect(attrs[:grid_cell_edit_url_value]).to eq("/orders/7")
      expect(attrs[:grid_cell_edit_field_value]).to eq(:name)
      expect(attrs[:grid_cell_edit_original_value_value]).to eq("Acme")
    end

    it "falls back to nil url when no Proc and polymorphic_path raises" do
      column = StimulusTables::Column.new(:name, editable: true)
      attrs  = helper.cell_data_attrs(column, row)
      expect(attrs[:controller]).to eq("grid-cell-edit")
      expect(attrs[:grid_cell_edit_url_value]).to be_nil
    end

    describe "cell_edit_trigger" do
      it "renders dblclick action by default for editable columns" do
        column = StimulusTables::Column.new(:name, editable: true)
        attrs = helper.cell_data_attrs(column, row)
        expect(attrs[:action]).to eq("dblclick->grid-cell-edit#start")
      end

      it "renders click action when cell_edit_trigger: :click" do
        column = StimulusTables::Column.new(:name,
                                             editable: true,
                                             cell_edit_trigger: :click)
        attrs = helper.cell_data_attrs(column, row)
        expect(attrs[:action]).to eq("click->grid-cell-edit#start")
      end

      it "renders focus action when cell_edit_trigger: :focus" do
        column = StimulusTables::Column.new(:name,
                                             editable: true,
                                             cell_edit_trigger: :focus)
        attrs = helper.cell_data_attrs(column, row)
        expect(attrs[:action]).to eq("focus->grid-cell-edit#start")
      end
    end
  end

  describe "#render_cell" do
    let(:helper_class) do
      Class.new do
        include ActionView::Helpers::NumberHelper
        include StimulusTables::ViewHelpers
        # Spy: record what render was called with so the test can assert.
        attr_reader :render_calls
        def initialize
          @render_calls = []
        end
        def render(*args, **kwargs)
          @render_calls << [args, kwargs]
          "<rendered>"
        end
      end
    end
    let(:helper) { helper_class.new }
    let(:row) { Struct.new(:name).new("Acme") }

    it "falls through to cell_value_for when no component or partial" do
      column = StimulusTables::Column.new(:name)
      expect(helper.render_cell(column, row)).to eq("Acme")
      expect(helper.render_calls).to be_empty
    end

    it "renders the partial with row/column/value locals when partial: is set" do
      column = StimulusTables::Column.new(:name, partial: "x/y")
      helper.render_cell(column, row)

      args, kwargs = helper.render_calls.first
      expect(args).to be_empty
      expect(kwargs[:partial]).to eq("x/y")
      expect(kwargs[:locals]).to eq(row: row, column: column, value: "Acme")
    end

    it "instantiates the component with row/column kwargs and renders it" do
      component_class = Class.new do
        attr_reader :row, :column
        def initialize(row:, column:)
          @row = row
          @column = column
        end
      end
      column = StimulusTables::Column.new(:name, component: component_class)
      helper.render_cell(column, row)

      args, _kwargs = helper.render_calls.first
      expect(args.first).to be_a(component_class)
      expect(args.first.row).to eq(row)
      expect(args.first.column).to eq(column)
    end

    it "prefers component over partial when both are set" do
      component_class = Class.new do
        def initialize(row:, column:); end
      end
      column = StimulusTables::Column.new(:name,
                                           component: component_class,
                                           partial: "x/y")
      helper.render_cell(column, row)

      args, kwargs = helper.render_calls.first
      expect(args.first).to be_a(component_class)
      expect(kwargs).to be_empty
    end
  end
end
