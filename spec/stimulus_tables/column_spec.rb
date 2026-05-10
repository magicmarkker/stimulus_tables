require "spec_helper"

RSpec.describe StimulusTables::Column do
  describe "#name" do
    it "exposes the field name passed at construction" do
      expect(described_class.new(:total).name).to eq(:total)
    end
  end

  describe "#header" do
    it "humanizes the field name by default" do
      expect(described_class.new(:order_total).header).to eq("Order total")
    end

    it "uses an explicit header when provided" do
      column = described_class.new(:total, header: "Order Total")
      expect(column.header).to eq("Order Total")
    end
  end

  describe "#align" do
    it "defaults to :left" do
      expect(described_class.new(:name).align).to eq(:left)
    end

    it "uses an explicit alignment" do
      expect(described_class.new(:total, align: :right).align).to eq(:right)
    end
  end

  describe "#width" do
    it "is nil (auto) by default" do
      expect(described_class.new(:name).width).to be_nil
    end

    it "exposes an explicit width in pixels" do
      expect(described_class.new(:id, width: 80).width).to eq(80)
    end
  end

  describe "#min_width" do
    it "is nil by default" do
      expect(described_class.new(:name).min_width).to be_nil
    end

    it "exposes an explicit min_width" do
      expect(described_class.new(:name, min_width: 120).min_width).to eq(120)
    end
  end

  describe "#sortable?" do
    it "defaults to false" do
      expect(described_class.new(:name).sortable?).to be(false)
    end

    it "is true when enabled" do
      expect(described_class.new(:name, sortable: true).sortable?).to be(true)
    end
  end

  describe "#resizable?" do
    it "defaults to true" do
      expect(described_class.new(:name).resizable?).to be(true)
    end

    it "is false when disabled" do
      expect(described_class.new(:name, resizable: false).resizable?).to be(false)
    end
  end

  describe "#editable?" do
    it "defaults to false" do
      expect(described_class.new(:name).editable?).to be(false)
    end

    it "is true when enabled" do
      expect(described_class.new(:name, editable: true).editable?).to be(true)
    end
  end

  describe "#filterable?" do
    it "is false by default" do
      expect(described_class.new(:name).filterable?).to be(false)
    end

    it "is true when a filter type is configured" do
      expect(described_class.new(:name, filter: :text).filterable?).to be(true)
    end

    it "is false when filter is explicitly nil/false" do
      expect(described_class.new(:name, filter: false).filterable?).to be(false)
    end
  end

  describe "#format" do
    it "is nil by default (raw value)" do
      expect(described_class.new(:name).format).to be_nil
    end

    it "exposes the configured formatter symbol" do
      expect(described_class.new(:total, format: :money).format).to eq(:money)
    end
  end

  describe "#component / #partial" do
    it "are nil by default" do
      column = described_class.new(:name)
      expect(column.component).to be_nil
      expect(column.partial).to be_nil
    end

    it "expose configured custom renderers" do
      badge = Class.new
      column = described_class.new(:status, component: badge)
      expect(column.component).to eq(badge)

      column = described_class.new(:actions, partial: "orders/row_actions")
      expect(column.partial).to eq("orders/row_actions")
    end
  end

  describe "#cell_edit_url" do
    it "is nil by default" do
      expect(described_class.new(:name).cell_edit_url).to be_nil
    end

    it "exposes a configured Proc for resolving an edit URL per row" do
      proc = ->(row) { "/orders/#{row.id}" }
      column = described_class.new(:name, cell_edit_url: proc)
      expect(column.cell_edit_url).to eq(proc)
    end
  end

  describe "#cell_edit_trigger" do
    it "defaults to :dblclick" do
      expect(described_class.new(:name).cell_edit_trigger).to eq(:dblclick)
    end

    it "exposes the configured trigger symbol (e.g., :click)" do
      column = described_class.new(:name, editable: true, cell_edit_trigger: :click)
      expect(column.cell_edit_trigger).to eq(:click)
    end

    it "exposes :focus when configured" do
      column = described_class.new(:name, editable: true, cell_edit_trigger: :focus)
      expect(column.cell_edit_trigger).to eq(:focus)
    end
  end

  describe "#value_for" do
    it "extracts the field by sending its name to the row" do
      row = Struct.new(:name).new("Acme Corp")
      expect(described_class.new(:name).value_for(row)).to eq("Acme Corp")
    end

    it "propagates NoMethodError if the row lacks the field" do
      row = Struct.new(:name).new("Acme")
      expect { described_class.new(:total).value_for(row) }.to raise_error(NoMethodError)
    end
  end
end
