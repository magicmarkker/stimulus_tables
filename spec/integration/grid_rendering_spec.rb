require "rails_helper"

RSpec.describe "rendering stimulus_tables/_grid.html.erb", type: :view do
  let(:columns) { [StimulusTables::Column.new(:name)] }
  let(:grid) do
    StimulusTables::Grid.new(rows: [], columns: columns, url: "/orders", total: 48_312)
  end

  subject(:html) { render_partial("stimulus_tables/grid", grid: grid) }

  it "wraps the grid in a div with the right class and ARIA role" do
    expect(html).to have_selector('div.st-grid[role="grid"]')
  end

  it "wires Stimulus controllers on the root element" do
    expect(html).to have_selector('div.st-grid[data-controller~="grid"]')
    expect(html).to have_selector('div.st-grid[data-controller~="grid-window"]')
  end

  it "exposes the grid url as a Stimulus value" do
    expect(html).to have_selector('div.st-grid[data-grid-url-value="/orders"]')
  end

  it "exposes the total row count" do
    expect(html).to have_selector('div.st-grid[data-grid-total-value="48312"]')
  end

  it "sets aria-rowcount from total" do
    expect(html).to have_selector('div.st-grid[aria-rowcount="48312"]')
  end
end
