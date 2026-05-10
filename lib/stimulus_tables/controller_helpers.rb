require_relative "query"

module StimulusTables
  # Mixin that turns a controller's `params` into a sorted/filtered scope in
  # one line. Pairs `StimulusTables::Query` (the URL-contract parser) with
  # the apply step — chaining `.order`, `.where`, `.offset`, `.limit` onto
  # an ActiveRecord scope.
  #
  #   class OrdersController < ApplicationController
  #     include StimulusTables::ControllerHelpers
  #
  #     def index
  #       @orders = grid_query(
  #         Order.all,
  #         allowed_sorts:   %i[name total created_at],
  #         allowed_filters: %i[status total],
  #         search_with:     ->(scope, q) { scope.where("name ILIKE ?", "%#{q}%") }
  #       )
  #       @grid_query = current_grid_query   # parsed Query for the view layer
  #     end
  #   end
  #
  # Operators (filter values may be either a scalar or `{op => value}`):
  #
  #   :eq   → scope.where(col => value)
  #   :gte  → scope.where("col >= ?", value)
  #   :lte  → scope.where("col <= ?", value)
  #   :gt   → scope.where("col > ?",  value)
  #   :lt   → scope.where("col < ?",  value)
  #   :from → scope.where("col >= ?", value)   # alias for :gte (date-range UI)
  #   :to   → scope.where("col <= ?", value)   # alias for :lte (date-range UI)
  #
  # Unknown operators raise `ArgumentError` — controllers shouldn't silently
  # drop filter conditions they don't understand. (The Query parser handles
  # *column*-level allowlisting; this guards the *operator* surface.)
  #
  # Search is intentionally not auto-applied: the search column(s) are
  # app-specific (often spans joins, ILIKE, full-text, etc.). Pass a
  # `search_with:` proc to opt in:
  #
  #   search_with: ->(scope, q) { scope.where("name ILIKE ?", "%#{q}%") }
  #
  # The proc is called only when `q` is present (Query already strips blank).
  module ControllerHelpers
    # SQL fragment per operator. `nil` means "use the equality form
    # `.where(col => value)`" rather than a SQL fragment — keeps the common
    # case (scalar / `:eq`) parameterised by Rails.
    OPERATOR_SQL = {
      eq:   nil,
      gte:  ">=",
      lte:  "<=",
      gt:   ">",
      lt:   "<",
      from: ">=",
      to:   "<="
    }.freeze
    private_constant :OPERATOR_SQL

    # Parses params via `StimulusTables::Query`, applies sort/filters/
    # (optional) search/offset+limit to `scope`, and returns the chained
    # scope. The parsed Query is stashed in `@_stimulus_tables_query` so
    # `current_grid_query` can hand it to the view layer.
    #
    # @param scope [#order, #where, #offset, #limit] anything quack-typed as
    #   an AR relation — tests pass a fake recorder.
    # @param allowed_sorts [Array<Symbol>] sort column allowlist.
    # @param allowed_filters [Array<Symbol>] filter column allowlist.
    # @param params [Hash, nil] override controller's `params` (mostly for
    #   tests / non-controller use).
    # @param search_with [#call, nil] optional `(scope, q) -> scope` proc
    #   invoked when `q` is present.
    def grid_query(scope, allowed_sorts:, allowed_filters:, params: nil, search_with: nil)
      query = Query.parse(
        params || self.params,
        allowed_sorts: allowed_sorts,
        allowed_filters: allowed_filters
      )
      @_stimulus_tables_query = query

      ControllerHelpers.apply(query, scope, search_with: search_with)
    end

    # The Query value object from the most recent `grid_query` call (or
    # nil if none yet). Lets controllers expose `@grid_query = current_grid_query`
    # without a second parse.
    def current_grid_query
      @_stimulus_tables_query
    end

    # Module-function form: applies an already-parsed Query to a scope.
    # Exposed for callers that want to parse once and apply to multiple
    # scopes, or that aren't a controller at all.
    def self.apply(query, scope, search_with: nil)
      scope = apply_sort(query, scope)
      scope = apply_filters(query, scope)
      scope = apply_search(query, scope, search_with)
      scope = apply_pagination(query, scope)
      scope
    end

    class << self
      private

      def apply_sort(query, scope)
        return scope if query.sort.empty?

        # `query.sort` is an array of [col, dir] pairs in the user's order.
        # Hash[] preserves insertion order so a single .order(...) call
        # carries the multi-column sort intact.
        scope.order(Hash[query.sort])
      end

      def apply_filters(query, scope)
        query.filters.each do |col, value|
          scope = if value.is_a?(Hash)
                    apply_operator_filter(scope, col, value)
                  else
                    scope.where(col => value)
                  end
        end
        scope
      end

      def apply_operator_filter(scope, col, ops)
        ops.each do |op, value|
          unless OPERATOR_SQL.key?(op)
            raise ArgumentError,
                  "Unknown filter operator #{op.inspect} for column #{col.inspect}. " \
                  "Supported: #{OPERATOR_SQL.keys.map(&:inspect).join(", ")}"
          end

          sql_op = OPERATOR_SQL[op]
          scope = if sql_op.nil?
                    scope.where(col => value)
                  else
                    scope.where("#{col} #{sql_op} ?", value)
                  end
        end
        scope
      end

      def apply_search(query, scope, search_with)
        return scope if query.search.nil? || search_with.nil?

        search_with.call(scope, query.search)
      end

      def apply_pagination(query, scope)
        return scope if query.limit.nil?

        scope.offset(query.offset).limit(query.limit)
      end
    end
  end
end
