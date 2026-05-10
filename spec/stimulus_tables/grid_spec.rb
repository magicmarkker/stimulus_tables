require "spec_helper"

RSpec.describe StimulusTables::Grid do
  let(:rows)    { [Struct.new(:name).new("Acme"), Struct.new(:name).new("Beta")] }
  let(:columns) { [StimulusTables::Column.new(:name)] }

  def build(**overrides)
    described_class.new(rows: rows, columns: columns, url: "/orders", **overrides)
  end

  describe "construction" do
    it "exposes the rows, columns, and url passed in" do
      grid = build
      expect(grid.rows).to eq(rows)
      expect(grid.columns).to eq(columns)
      expect(grid.url).to eq("/orders")
    end

    it "requires :url (kwarg)" do
      expect {
        described_class.new(rows: rows, columns: columns)
      }.to raise_error(ArgumentError, /missing keyword: :url/)
    end
  end

  describe "#total" do
    it "defaults to rows.size when not specified (non-virtualized usage)" do
      expect(build.total).to eq(2)
    end

    it "uses an explicit total (virtualized: rows is just a window)" do
      expect(build(total: 48_312).total).to eq(48_312)
    end
  end

  describe "#row_height" do
    it "defaults to 44 (matches design.md / preview.html)" do
      expect(build.row_height).to eq(44)
    end

    it "is overridable" do
      expect(build(row_height: 32).row_height).to eq(32)
    end
  end

  describe "#virtualized?" do
    it "defaults to false (non-virtualized rendering path)" do
      grid = build
      expect(grid.virtualized).to eq(false)
      expect(grid.virtualized?).to eq(false)
    end

    it "is true when virtualized: true is passed" do
      grid = build(virtualized: true)
      expect(grid.virtualized?).to eq(true)
    end
  end

  describe "#viewport_height" do
    it "defaults to 480" do
      expect(build.viewport_height).to eq(480)
    end

    it "is overridable" do
      expect(build(viewport_height: 720).viewport_height).to eq(720)
    end
  end

  describe "#selectable?" do
    it "defaults to false (no selection checkbox column)" do
      grid = build
      expect(grid.selectable).to eq(false)
      expect(grid.selectable?).to eq(false)
    end

    it "is true when selectable: true is passed" do
      grid = build(selectable: true)
      expect(grid.selectable?).to eq(true)
    end
  end

  describe "sort / filters / search" do
    it "default to empty / nil" do
      grid = build
      expect(grid.sort).to eq([])
      expect(grid.filters).to eq({})
      expect(grid.search).to be_nil
    end

    it "expose configured values" do
      grid = build(sort: [[:name, :asc]], filters: {status: "open"}, search: "acme")
      expect(grid.sort).to eq([[:name, :asc]])
      expect(grid.filters).to eq(status: "open")
      expect(grid.search).to eq("acme")
    end
  end

  # `Grid.build` is the orchestration target the view helper delegates to —
  # by extracting it here, the helper layer stays trivial and `grid_for` can
  # be a one-liner over `Grid.build`.
  describe ".build" do
    it "yields a Builder for column declarations" do
      grid = described_class.build(rows, url: "/orders") do |g|
        g.column :name
        g.column :total, align: :right
      end

      expect(grid.columns.map(&:name)).to eq(%i[name total])
      expect(grid.columns[1].align).to eq(:right)
    end

    it "passes top-level options through to Grid.new" do
      grid = described_class.build([], url: "/orders", row_height: 32, total: 100)
      expect(grid.url).to eq("/orders")
      expect(grid.row_height).to eq(32)
      expect(grid.total).to eq(100)
    end

    it "works without a block (no columns)" do
      grid = described_class.build([], url: "/orders")
      expect(grid.columns).to eq([])
    end
  end
end
