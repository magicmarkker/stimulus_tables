module StimulusTables
  # Value object that parses sort/filter/search/pagination params into a
  # normalized, allowlist-validated shape the controller layer can hand
  # to ActiveRecord scopes.
  #
  # The URL contract this class enforces is documented in design.md §4.2.
  class Query
    SORT_DIRECTIONS = %i[asc desc].freeze
    private_constant :SORT_DIRECTIONS

    def self.parse(params, allowed_sorts: [], allowed_filters: [])
      new(params, allowed_sorts: allowed_sorts, allowed_filters: allowed_filters)
    end

    attr_reader :sort, :filters, :search, :offset, :limit,
                :rejected_sorts, :rejected_filters

    def initialize(params, allowed_sorts:, allowed_filters:)
      @params = params
      @allowed_sorts = allowed_sorts.map(&:to_sym)
      @allowed_filters = allowed_filters.map(&:to_sym)

      @sort, @rejected_sorts = parse_sort
      @filters, @rejected_filters = parse_filters
      @search = parse_search
      @offset = parse_integer(:offset, default: 0, min: 0)
      @limit = parse_integer(:limit, default: nil, min: 1)
    end

    private

    # Reads a value from `@params` accepting either string or symbol keys.
    def fetch_param(key)
      @params[key.to_s] || @params[key.to_sym]
    end

    def parse_sort
      raw = fetch_param(:sort)
      return [[], []] if raw.nil? || raw.to_s.empty?

      accepted = []
      rejected = []

      raw.to_s.split(",").each do |entry|
        entry = entry.strip
        next if entry.empty?

        col_str, dir_str = entry.split(":", 2)
        col = col_str.to_sym
        dir = (dir_str || "asc").to_sym

        unless SORT_DIRECTIONS.include?(dir)
          rejected << col
          next
        end

        if @allowed_sorts.include?(col)
          accepted << [col, dir]
        else
          rejected << col
        end
      end

      [accepted, rejected]
    end

    def parse_filters
      raw = fetch_param(:filters)
      return [{}, []] unless raw.is_a?(Hash)

      accepted = {}
      rejected = []

      raw.each do |col_key, value|
        col = col_key.to_sym

        unless @allowed_filters.include?(col)
          rejected << col
          next
        end

        normalized = normalize_filter_value(value)
        accepted[col] = normalized unless normalized.nil?
      end

      [accepted, rejected]
    end

    def parse_search
      raw = fetch_param(:q)
      return nil if raw.nil?

      stripped = raw.to_s.strip
      stripped.empty? ? nil : stripped
    end

    # Coerce a Rails-style param to Integer. Returns `default` on any failure
    # (non-numeric, missing) or when the result falls below `min`.
    def parse_integer(key, default:, min:)
      raw = fetch_param(key)
      return default if raw.nil? || raw.to_s.empty?

      coerced = Integer(raw.to_s, 10)
      coerced >= min ? coerced : default
    rescue ArgumentError, TypeError
      default
    end

    # A filter value is either a scalar (string/number) or an operator hash
    # like `{ gte: "100" }` or `{ from: "...", to: "..." }`. Returns nil to
    # signal "drop this filter" (blank scalar, or empty operator hash).
    def normalize_filter_value(value)
      if value.is_a?(Hash)
        compacted = value.each_with_object({}) do |(op_key, op_val), memo|
          next if op_val.nil? || op_val.to_s.empty?

          memo[op_key.to_sym] = op_val
        end
        compacted.empty? ? nil : compacted
      else
        value.nil? || value.to_s.empty? ? nil : value
      end
    end
  end
end
