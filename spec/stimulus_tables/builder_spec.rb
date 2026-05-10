require "spec_helper"

RSpec.describe StimulusTables::Builder do
  describe "#columns" do
    it "starts empty" do
      expect(described_class.new.columns).to eq([])
    end
  end

  describe "#column" do
    it "appends a Column to #columns" do
      builder = described_class.new
      builder.column(:name)

      expect(builder.columns.size).to eq(1)
      expect(builder.columns.first).to be_a(StimulusTables::Column)
      expect(builder.columns.first.name).to eq(:name)
    end

    it "passes options through to the Column" do
      builder = described_class.new
      builder.column(:total, align: :right, sortable: true)

      column = builder.columns.first
      expect(column.align).to eq(:right)
      expect(column).to be_sortable
    end

    it "preserves declaration order across multiple columns" do
      builder = described_class.new
      builder.column(:id)
      builder.column(:name)
      builder.column(:total)

      expect(builder.columns.map(&:name)).to eq(%i[id name total])
    end

    it "returns the appended column for chaining or capture" do
      builder = described_class.new
      result = builder.column(:name)

      expect(result).to equal(builder.columns.first)
    end
  end
end
