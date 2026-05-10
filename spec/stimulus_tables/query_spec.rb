require "spec_helper"
require "stimulus_tables/query"

RSpec.describe StimulusTables::Query do
  describe ".parse with empty params" do
    it "returns sensible defaults" do
      query = described_class.parse({}, allowed_sorts: [:name], allowed_filters: [:status])

      expect(query.sort).to eq([])
      expect(query.filters).to eq({})
      expect(query.search).to be_nil
      expect(query.offset).to eq(0)
      expect(query.limit).to be_nil
      expect(query.rejected_sorts).to eq([])
      expect(query.rejected_filters).to eq([])
    end
  end

  describe "#sort" do
    it "parses a single column with a direction" do
      query = described_class.parse({ "sort" => "name:asc" }, allowed_sorts: [:name])
      expect(query.sort).to eq([[:name, :asc]])
    end

    it "parses multiple comma-separated columns" do
      query = described_class.parse(
        { "sort" => "name:asc,total:desc" },
        allowed_sorts: [:name, :total]
      )
      expect(query.sort).to eq([[:name, :asc], [:total, :desc]])
    end

    it "defaults missing direction to :asc" do
      query = described_class.parse({ "sort" => "name" }, allowed_sorts: [:name])
      expect(query.sort).to eq([[:name, :asc]])
    end

    it "rejects entries with an invalid direction" do
      query = described_class.parse({ "sort" => "name:bogus" }, allowed_sorts: [:name])
      expect(query.sort).to eq([])
      expect(query.rejected_sorts).to eq([:name])
    end

    it "rejects columns not in allowed_sorts and records them" do
      query = described_class.parse(
        { "sort" => "name:asc,unknown:desc" },
        allowed_sorts: [:name, :total]
      )
      expect(query.sort).to eq([[:name, :asc]])
      expect(query.rejected_sorts).to eq([:unknown])
    end

    it "reads sort from a symbol-keyed params hash" do
      query = described_class.parse({ sort: "name:desc" }, allowed_sorts: [:name])
      expect(query.sort).to eq([[:name, :desc]])
    end

    it "ignores empty sort entries from stray commas" do
      query = described_class.parse(
        { "sort" => "name:asc,," },
        allowed_sorts: [:name]
      )
      expect(query.sort).to eq([[:name, :asc]])
      expect(query.rejected_sorts).to eq([])
    end
  end

  describe "#filters" do
    it "parses a scalar filter value" do
      query = described_class.parse(
        { "filters" => { "status" => "open" } },
        allowed_filters: [:status]
      )
      expect(query.filters).to eq(status: "open")
    end

    it "parses an operator hash filter" do
      query = described_class.parse(
        { "filters" => { "total" => { "gte" => "100" } } },
        allowed_filters: [:total]
      )
      expect(query.filters).to eq(total: { gte: "100" })
    end

    it "parses a date range filter (from/to)" do
      query = described_class.parse(
        {
          "filters" => {
            "created_at" => { "from" => "2026-04-01", "to" => "2026-04-30" }
          }
        },
        allowed_filters: [:created_at]
      )
      expect(query.filters).to eq(
        created_at: { from: "2026-04-01", to: "2026-04-30" }
      )
    end

    it "rejects columns not in allowed_filters and records them" do
      query = described_class.parse(
        { "filters" => { "status" => "open", "secret" => "x" } },
        allowed_filters: [:status]
      )
      expect(query.filters).to eq(status: "open")
      expect(query.rejected_filters).to eq([:secret])
    end

    it "drops blank scalar filter values" do
      query = described_class.parse(
        { "filters" => { "status" => "" } },
        allowed_filters: [:status]
      )
      expect(query.filters).to eq({})
      expect(query.rejected_filters).to eq([])
    end

    it "drops blank values inside operator hashes" do
      query = described_class.parse(
        { "filters" => { "created_at" => { "from" => "2026-04-01", "to" => "" } } },
        allowed_filters: [:created_at]
      )
      expect(query.filters).to eq(created_at: { from: "2026-04-01" })
    end

    it "drops a filter whose operator hash is entirely blank" do
      query = described_class.parse(
        { "filters" => { "created_at" => { "from" => "", "to" => "" } } },
        allowed_filters: [:created_at]
      )
      expect(query.filters).to eq({})
    end

    it "reads filters from a symbol-keyed params hash with symbol-keyed values" do
      query = described_class.parse(
        { filters: { status: "open" } },
        allowed_filters: [:status]
      )
      expect(query.filters).to eq(status: "open")
    end
  end

  describe "#search" do
    it "exposes the q param" do
      query = described_class.parse({ "q" => "acme" })
      expect(query.search).to eq("acme")
    end

    it "reads q from a symbol-keyed params hash" do
      query = described_class.parse({ q: "acme" })
      expect(query.search).to eq("acme")
    end

    it "is nil when q is blank" do
      expect(described_class.parse({ "q" => "" }).search).to be_nil
    end

    it "is nil when q is whitespace only" do
      expect(described_class.parse({ "q" => "   " }).search).to be_nil
    end

    it "strips surrounding whitespace" do
      expect(described_class.parse({ "q" => "  acme  " }).search).to eq("acme")
    end
  end

  describe "#offset" do
    it "defaults to 0 when absent" do
      expect(described_class.parse({}).offset).to eq(0)
    end

    it "coerces a string offset to Integer" do
      expect(described_class.parse({ "offset" => "300" }).offset).to eq(300)
    end

    it "accepts an Integer offset directly" do
      expect(described_class.parse({ "offset" => 80 }).offset).to eq(80)
    end

    it "reads offset from a symbol-keyed params hash" do
      expect(described_class.parse({ offset: "120" }).offset).to eq(120)
    end

    it "falls back to 0 when offset is non-numeric" do
      expect(described_class.parse({ "offset" => "garbage" }).offset).to eq(0)
    end

    it "falls back to 0 when offset is negative" do
      expect(described_class.parse({ "offset" => "-5" }).offset).to eq(0)
    end
  end

  describe "#limit" do
    it "defaults to nil when absent" do
      expect(described_class.parse({}).limit).to be_nil
    end

    it "coerces a string limit to Integer" do
      expect(described_class.parse({ "limit" => "80" }).limit).to eq(80)
    end

    it "reads limit from a symbol-keyed params hash" do
      expect(described_class.parse({ limit: 25 }).limit).to eq(25)
    end

    it "falls back to nil when limit is non-numeric" do
      expect(described_class.parse({ "limit" => "garbage" }).limit).to be_nil
    end

    it "falls back to nil when limit is non-positive" do
      expect(described_class.parse({ "limit" => "0" }).limit).to be_nil
      expect(described_class.parse({ "limit" => "-10" }).limit).to be_nil
    end
  end
end
