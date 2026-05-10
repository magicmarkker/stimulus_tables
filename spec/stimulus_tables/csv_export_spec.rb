require "spec_helper"
require "stimulus_tables/csv_export"

RSpec.describe StimulusTables::CsvExport do
  # Light Struct-based row that quacks like an ActiveRecord row for the
  # purposes of `column.value_for(row)` (which `public_send`s the column name).
  Order = Struct.new(:id, :name, :total, :notes, keyword_init: true) unless defined?(Order)

  def grid_with(rows, columns: nil)
    StimulusTables::Grid.build(rows, url: "/orders") do |g|
      if columns
        columns.each { |args| g.column(*args[:positional], **args.fetch(:options, {})) }
      else
        g.column :id
        g.column :name
        g.column :total, format: :money, align: :right
      end
    end
  end

  let(:rows) do
    [
      Order.new(id: 1, name: "Acme Corp",       total: 1240.5, notes: "first"),
      Order.new(id: 2, name: "Beta Industries", total: 382.0,  notes: "second")
    ]
  end

  describe ".call" do
    it "returns a CSV string with header row plus one row per record" do
      csv = described_class.call(grid_with(rows))

      expect(csv).to eq(<<~CSV)
        Id,Name,Total
        1,Acme Corp,1240.5
        2,Beta Industries,382.0
      CSV
    end

    it "emits only the header row when rows are empty" do
      expect(described_class.call(grid_with([]))).to eq("Id,Name,Total\n")
    end

    it "returns an empty string when headers: false and no rows" do
      expect(described_class.call(grid_with([]), headers: false)).to eq("")
    end

    it "omits the header row when headers: false" do
      csv = described_class.call(grid_with(rows), headers: false)
      expect(csv).to eq("1,Acme Corp,1240.5\n2,Beta Industries,382.0\n")
    end

    it "emits columns in grid.columns order" do
      grid = StimulusTables::Grid.build(rows, url: "/o") do |g|
        g.column :total
        g.column :id
        g.column :name
      end

      csv = described_class.call(grid)
      expect(csv.lines.first).to eq("Total,Id,Name\n")
      expect(csv.lines[1]).to eq("1240.5,1,Acme Corp\n")
    end

    it "uses column.header for the CSV header (humanized name by default)" do
      grid = StimulusTables::Grid.build(rows, url: "/o") do |g|
        g.column :id
        g.column :name, header: "Customer Name"
      end

      expect(described_class.call(grid).lines.first).to eq("Id,Customer Name\n")
    end

    it "emits an empty cell for nil values" do
      rows_with_nil = [Order.new(id: 1, name: nil, total: nil, notes: nil)]
      csv = described_class.call(grid_with(rows_with_nil))

      expect(csv).to eq("Id,Name,Total\n1,,\n")
    end

    it "quotes values that contain commas" do
      r = [Order.new(id: 1, name: "Smith, John", total: 10, notes: "")]
      csv = described_class.call(grid_with(r))

      expect(csv).to include(%(1,"Smith, John",10\n))
    end

    it "quotes values that contain newlines" do
      r = [Order.new(id: 1, name: "Line1\nLine2", total: 10, notes: "")]
      csv = described_class.call(grid_with(r))

      expect(csv).to include(%(1,"Line1\nLine2",10\n))
    end

    it "escapes double quotes inside values" do
      r = [Order.new(id: 1, name: %(He said "hi"), total: 10, notes: "")]
      csv = described_class.call(grid_with(r))

      # CSV doubles internal quotes and wraps the field.
      expect(csv).to include(%(1,"He said ""hi""",10\n))
    end

    it "stringifies non-string non-nil values via to_s" do
      r = [Order.new(id: 42, name: :acme, total: 10, notes: nil)]
      csv = described_class.call(grid_with(r))

      expect(csv.lines[1]).to eq("42,acme,10\n")
    end

    describe "format_values: true" do
      it "formats :money columns as a plain decimal with two places" do
        csv = described_class.call(grid_with(rows), format_values: true)

        expect(csv).to eq(<<~CSV)
          Id,Name,Total
          1,Acme Corp,1240.50
          2,Beta Industries,382.00
        CSV
      end

      it "emits an empty cell for nil :money values" do
        r = [Order.new(id: 1, name: "X", total: nil, notes: nil)]
        csv = described_class.call(grid_with(r), format_values: true)

        expect(csv).to eq("Id,Name,Total\n1,X,\n")
      end

      it "leaves columns without a format as raw to_s" do
        grid = StimulusTables::Grid.build(rows, url: "/o") do |g|
          g.column :id
          g.column :name
        end

        csv = described_class.call(grid, format_values: true)
        expect(csv.lines[1]).to eq("1,Acme Corp\n")
      end
    end

    describe "format_values: false (default)" do
      it "emits raw values, ignoring :money formatting" do
        csv = described_class.call(grid_with(rows))
        # 1240.5, not "1240.50" — Excel applies its own currency format.
        expect(csv).to include("1240.5")
        expect(csv).not_to include("$")
        expect(csv).not_to include("1,240")
      end
    end

    describe "columns: option" do
      it "filters grid.columns to the requested names, in that order" do
        grid = grid_with(rows)
        csv  = described_class.call(grid, columns: [:name, :total])

        expect(csv).to eq(<<~CSV)
          Name,Total
          Acme Corp,1240.5
          Beta Industries,382.0
        CSV
      end

      it "preserves the requested order regardless of grid.columns order" do
        grid = grid_with(rows)
        csv  = described_class.call(grid, columns: [:total, :id])

        expect(csv.lines.first).to eq("Total,Id\n")
        expect(csv.lines[1]).to eq("1240.5,1\n")
      end

      it "defaults to all of grid.columns when not provided" do
        grid = grid_with(rows)
        expect(described_class.call(grid).lines.first).to eq("Id,Name,Total\n")
      end
    end
  end

  describe ".each_row" do
    it "yields each CSV line (header + body) as a String with trailing \\n" do
      lines = []
      described_class.each_row(grid_with(rows)) { |line| lines << line }

      expect(lines).to eq([
        "Id,Name,Total\n",
        "1,Acme Corp,1240.5\n",
        "2,Beta Industries,382.0\n"
      ])
    end

    it "skips the header line when headers: false" do
      lines = []
      described_class.each_row(grid_with(rows), headers: false) { |line| lines << line }

      expect(lines).to eq([
        "1,Acme Corp,1240.5\n",
        "2,Beta Industries,382.0\n"
      ])
    end

    it "yields just the header for an empty grid" do
      lines = []
      described_class.each_row(grid_with([])) { |line| lines << line }

      expect(lines).to eq(["Id,Name,Total\n"])
    end

    it "returns an Enumerator when no block is given" do
      enum = described_class.each_row(grid_with(rows))
      expect(enum).to be_a(Enumerator)
      expect(enum.to_a.size).to eq(3)
    end

    it "is consistent with .call (each_row.to_a.join == call)" do
      grid = grid_with(rows)
      joined = described_class.each_row(grid).to_a.join

      expect(joined).to eq(described_class.call(grid))
    end
  end
end
