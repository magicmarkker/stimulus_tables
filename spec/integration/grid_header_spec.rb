require "rails_helper"

RSpec.describe "rendering stimulus_tables/_grid.html.erb — header", type: :view do
  let(:columns) do
    [
      StimulusTables::Column.new(:id,      width: 70),
      StimulusTables::Column.new(:name,    sortable: true, filter: :text),
      StimulusTables::Column.new(:total,   align: :right, sortable: true),
      StimulusTables::Column.new(:actions, resizable: false),
    ]
  end
  let(:sort) { [] }
  let(:grid) do
    StimulusTables::Grid.new(rows: [], columns: columns, url: "/orders", sort: sort)
  end

  subject(:html) { render_partial("stimulus_tables/grid", grid: grid) }

  describe "structure" do
    it "renders one rowgroup with a single header row" do
      expect(html).to have_selector('div.st-grid__header[role="rowgroup"]', count: 1)
      expect(html).to have_selector('div.st-grid__header-row[role="row"]', count: 1)
    end

    it "renders one columnheader per column" do
      expect(html).to have_selector('[role="columnheader"]', count: 4)
    end

    it "tags each header with data-grid-column" do
      %i[id name total actions].each do |name|
        expect(html).to have_selector(%([role="columnheader"][data-grid-column="#{name}"]))
      end
    end

    it "shows the humanized column header text" do
      %w[Id Name Total Actions].each do |label|
        expect(html).to have_selector('[role="columnheader"]', text: label)
      end
    end

    it "applies a per-column CSS class for layout targeting" do
      expect(html).to have_selector('[data-grid-column="id"].col-id')
      expect(html).to have_selector('[data-grid-column="name"].col-name')
    end
  end

  describe "width" do
    it "applies width as an inline style when set" do
      expect(html).to have_selector('[data-grid-column="id"][style*="70px"]')
    end

    it "omits a width style when not set" do
      style = html.find('[data-grid-column="name"]')[:style].to_s
      expect(style).not_to include("width:")
    end
  end

  describe "sortable affordances" do
    it "renders a sort indicator on sortable columns" do
      expect(html.find('[data-grid-column="name"]')).to  have_selector('.st-grid__sort-indicator')
      expect(html.find('[data-grid-column="total"]')).to have_selector('.st-grid__sort-indicator')
    end

    it "omits the sort indicator on non-sortable columns" do
      expect(html.find('[data-grid-column="id"]')).not_to      have_selector('.st-grid__sort-indicator')
      expect(html.find('[data-grid-column="actions"]')).not_to have_selector('.st-grid__sort-indicator')
    end

    it "marks sortable-but-unsorted columns with aria-sort='none'" do
      expect(html).to have_selector('[data-grid-column="name"][aria-sort="none"]')
      expect(html).to have_selector('[data-grid-column="total"][aria-sort="none"]')
    end

    it "omits aria-sort on non-sortable columns" do
      expect(html.find('[data-grid-column="id"]')[:"aria-sort"]).to be_nil
    end

    context "when sorted ascending" do
      let(:sort) { [[:name, :asc]] }

      it "sets aria-sort='ascending' on the sorted column" do
        expect(html).to have_selector('[data-grid-column="name"][aria-sort="ascending"]')
      end

      it "leaves other sortable columns at aria-sort='none'" do
        expect(html).to have_selector('[data-grid-column="total"][aria-sort="none"]')
      end
    end

    context "when sorted descending" do
      let(:sort) { [[:total, :desc]] }

      it "sets aria-sort='descending'" do
        expect(html).to have_selector('[data-grid-column="total"][aria-sort="descending"]')
      end
    end
  end

  describe "filter affordances" do
    it "renders a filter toggle on filterable columns" do
      expect(html.find('[data-grid-column="name"]')).to have_selector('button.st-grid__filter-toggle')
    end

    it "omits the filter toggle on non-filterable columns" do
      expect(html.find('[data-grid-column="id"]')).not_to    have_selector('.st-grid__filter-toggle')
      expect(html.find('[data-grid-column="total"]')).not_to have_selector('.st-grid__filter-toggle')
    end
  end

  describe "resize affordances" do
    it "renders a resize handle on resizable columns (default)" do
      %i[id name total].each do |name|
        expect(html.find(%([data-grid-column="#{name}"]))).to have_selector('.st-grid__resize-handle')
      end
    end

    it "omits the resize handle when resizable: false" do
      expect(html.find('[data-grid-column="actions"]')).not_to have_selector('.st-grid__resize-handle')
    end
  end
end
