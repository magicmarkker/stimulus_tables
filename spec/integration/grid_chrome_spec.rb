require "rails_helper"

RSpec.describe "rendering stimulus_tables/_grid.html.erb — chrome", type: :view do
  let(:rows) { [Struct.new(:id, :name).new(1, "Acme")] }
  let(:columns) { [StimulusTables::Column.new(:name, sortable: true)] }
  let(:grid_options) { {} }
  let(:grid) do
    StimulusTables::Grid.new(rows: rows, columns: columns, url: "/orders", total: 100, **grid_options)
  end

  subject(:html) { render_partial("stimulus_tables/grid", grid: grid) }

  describe "toolbar" do
    it "renders a toolbar" do
      expect(html).to have_selector('div.st-grid__toolbar')
    end

    it "renders a search input wired with a Stimulus action" do
      expect(html).to have_selector('.st-grid__toolbar input[type="search"][data-action*="grid#search"]')
    end

    context "with title set" do
      let(:grid_options) { {title: "Orders"} }

      it "renders the title" do
        expect(html).to have_selector('.st-grid__title', text: "Orders")
      end
    end

    context "without a title" do
      it "doesn't render a title element" do
        expect(html).not_to have_selector('.st-grid__title')
      end
    end

    context "with an active search value" do
      let(:grid_options) { {search: "acme"} }

      it "pre-fills the search input" do
        input = html.find('.st-grid__toolbar input[type="search"]')
        expect(input.value).to eq("acme")
      end
    end
  end

  describe "footer" do
    it "renders a footer" do
      expect(html).to have_selector('div.st-grid__footer')
    end

    it "shows the visible/total count" do
      expect(html.find('.st-grid__footer')).to have_text("Showing 1 of 100")
    end

    context "with active sort" do
      let(:grid_options) { {sort: [[:name, :asc]]} }

      it "shows an ascending sort summary" do
        expect(html.find('.st-grid__footer')).to have_text("sorted by Name ↑")
      end
    end

    context "with descending sort" do
      let(:grid_options) { {sort: [[:name, :desc]]} }

      it "shows a descending sort summary" do
        expect(html.find('.st-grid__footer')).to have_text("sorted by Name ↓")
      end
    end

    context "with no sort" do
      it "doesn't include a sort summary" do
        expect(html.find('.st-grid__footer')).not_to have_text("sorted by")
      end
    end
  end
end
