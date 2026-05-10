require "spec_helper"
require "stimulus_tables/controller_helpers"

# Records every method invocation on a Rails-like scope so we can assert on
# the exact chain `grid_query` builds. Each chain method returns `self` so
# composition (.where(...).order(...).offset(n).limit(m)) is preserved in the
# `calls` log in call order.
class FakeScope
  attr_reader :calls

  def initialize
    @calls = []
  end

  def order(*args, **kwargs)
    @calls << [:order, args, kwargs]
    self
  end

  def where(*args, **kwargs)
    @calls << [:where, args, kwargs]
    self
  end

  def offset(value)
    @calls << [:offset, value]
    self
  end

  def limit(value)
    @calls << [:limit, value]
    self
  end
end

# Fake controller mixing in the helpers — exercises the "called as an
# instance method on a controller" path (the way Rails apps will use it).
class FakeController
  include StimulusTables::ControllerHelpers

  attr_reader :params

  def initialize(params)
    @params = params
  end
end

RSpec.describe StimulusTables::ControllerHelpers do
  let(:scope) { FakeScope.new }

  def controller(params)
    FakeController.new(params)
  end

  describe "#grid_query — pass-through" do
    it "returns the scope unchanged when params are empty" do
      result = controller({}).grid_query(
        scope,
        allowed_sorts: [:name],
        allowed_filters: [:status]
      )

      expect(result).to be(scope)
      expect(scope.calls).to eq([])
    end

    it "uses an explicit params: argument when provided" do
      result = controller({}).grid_query(
        scope,
        allowed_sorts: [:name],
        allowed_filters: [],
        params: {"sort" => "name:asc"}
      )

      expect(result).to be(scope)
      expect(scope.calls).to eq([[:order, [{name: :asc}], {}]])
    end
  end

  describe "#grid_query — sort" do
    # ActiveRecord's `.order` accepts a hash positionally (`order({name: :asc})`),
    # not as kwargs — passing it as a kwargs hash makes Rails treat each key as
    # a SQL fragment direction. So we hand it in via the positional args slot.
    it "applies a single-column sort" do
      controller({"sort" => "name:asc"}).grid_query(
        scope,
        allowed_sorts: [:name],
        allowed_filters: []
      )

      expect(scope.calls).to eq([[:order, [{name: :asc}], {}]])
    end

    it "applies a multi-column sort in a single .order call, preserving order" do
      controller({"sort" => "name:asc,total:desc"}).grid_query(
        scope,
        allowed_sorts: [:name, :total],
        allowed_filters: []
      )

      expect(scope.calls.size).to eq(1)
      method, args, kwargs = scope.calls.first
      expect(method).to eq(:order)
      expect(args.size).to eq(1)
      expect(args.first.keys).to eq([:name, :total])
      expect(args.first).to eq(name: :asc, total: :desc)
      expect(kwargs).to eq({})
    end
  end

  describe "#grid_query — filters" do
    it "applies a scalar filter via .where(col => value)" do
      controller({"filters" => {"status" => "open"}}).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: [:status]
      )

      expect(scope.calls).to eq([[:where, [], {status: "open"}]])
    end

    it "applies a :gte operator filter as parameterised SQL" do
      controller({"filters" => {"total" => {"gte" => "100"}}}).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: [:total]
      )

      expect(scope.calls).to eq([[:where, ["total >= ?", "100"], {}]])
    end

    it "applies range filters (gte + lte) as two .where calls in order" do
      controller({"filters" => {"total" => {"gte" => "100", "lte" => "500"}}}).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: [:total]
      )

      expect(scope.calls).to eq([
        [:where, ["total >= ?", "100"], {}],
        [:where, ["total <= ?", "500"], {}]
      ])
    end

    it "supports :from as >= and :to as <=" do
      controller(
        {"filters" => {"created_at" => {"from" => "2026-04-01", "to" => "2026-04-30"}}}
      ).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: [:created_at]
      )

      expect(scope.calls).to eq([
        [:where, ["created_at >= ?", "2026-04-01"], {}],
        [:where, ["created_at <= ?", "2026-04-30"], {}]
      ])
    end

    it "supports :eq, :gt, :lt operators" do
      controller(
        {"filters" => {"total" => {"eq" => "10", "gt" => "5", "lt" => "20"}}}
      ).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: [:total]
      )

      expect(scope.calls).to eq([
        [:where, [], {total: "10"}],
        [:where, ["total > ?", "5"], {}],
        [:where, ["total < ?", "20"], {}]
      ])
    end

    it "raises ArgumentError naming the operator on unknown ops" do
      expect {
        controller({"filters" => {"total" => {"bogus" => "1"}}}).grid_query(
          scope,
          allowed_sorts: [],
          allowed_filters: [:total]
        )
      }.to raise_error(ArgumentError, /bogus/)
    end
  end

  describe "#grid_query — pagination" do
    it "applies offset + limit in that order when limit is set" do
      controller({"offset" => "300", "limit" => "80"}).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: []
      )

      expect(scope.calls).to eq([[:offset, 300], [:limit, 80]])
    end

    it "applies neither offset nor limit when limit is absent" do
      controller({"offset" => "300"}).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: []
      )

      expect(scope.calls).to eq([])
    end

    it "applies offset 0 + limit when only limit is given" do
      controller({"limit" => "80"}).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: []
      )

      expect(scope.calls).to eq([[:offset, 0], [:limit, 80]])
    end
  end

  describe "#grid_query — search_with proc" do
    it "calls the proc with (scope, q) when q is present" do
      received = nil
      search_with = ->(s, q) {
        received = [s, q]
        s.where("name ILIKE ?", "%#{q}%")
      }

      controller({"q" => "acme"}).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: [],
        search_with: search_with
      )

      expect(received).to eq([scope, "acme"])
      expect(scope.calls).to eq([[:where, ["name ILIKE ?", "%acme%"], {}]])
    end

    it "does not call the proc when q is missing" do
      called = false
      search_with = ->(_s, _q) {
        called = true
        scope
      }

      controller({}).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: [],
        search_with: search_with
      )

      expect(called).to be(false)
      expect(scope.calls).to eq([])
    end

    it "does not call the proc when q is blank" do
      called = false
      search_with = ->(_s, _q) {
        called = true
        scope
      }

      controller({"q" => "   "}).grid_query(
        scope,
        allowed_sorts: [],
        allowed_filters: [],
        search_with: search_with
      )

      expect(called).to be(false)
      expect(scope.calls).to eq([])
    end
  end

  describe "#grid_query — combined" do
    it "applies sort, filters, search, and pagination in a sensible order" do
      search_with = ->(s, q) { s.where("name ILIKE ?", "%#{q}%") }

      controller(
        {
          "sort" => "name:asc",
          "filters" => {"status" => "open", "total" => {"gte" => "100"}},
          "q" => "acme",
          "offset" => "20",
          "limit" => "10"
        }
      ).grid_query(
        scope,
        allowed_sorts: [:name],
        allowed_filters: [:status, :total],
        search_with: search_with
      )

      expect(scope.calls).to eq([
        [:order, [{name: :asc}], {}],
        [:where, [], {status: "open"}],
        [:where, ["total >= ?", "100"], {}],
        [:where, ["name ILIKE ?", "%acme%"], {}],
        [:offset, 20],
        [:limit, 10]
      ])
    end
  end

  describe "#current_grid_query" do
    it "exposes the parsed Query from the most recent grid_query call" do
      ctrl = controller({"sort" => "name:asc"})
      ctrl.grid_query(scope, allowed_sorts: [:name], allowed_filters: [])

      expect(ctrl.current_grid_query).to be_a(StimulusTables::Query)
      expect(ctrl.current_grid_query.sort).to eq([[:name, :asc]])
    end

    it "is nil before any grid_query call" do
      expect(controller({}).current_grid_query).to be_nil
    end
  end
end
