module StimulusTables
  # Finalised grid description: rows + columns + render-time options.
  #
  # Constructed by the `grid_for` helper from a `Builder` (columns) plus the
  # rows and options the caller passed. Read-only; the renderer + partials
  # consume it but never mutate it.
  #
  # `rows` may be:
  #   * the full dataset (non-virtualised usage; `total` defaults to rows.size)
  #   * a single window (virtualised usage; caller supplies an explicit `total`)
  class Grid
    # Constructs a Grid from a `grid_for(rows, **opts) { |g| ... }`-style call.
    # The view helper is a one-liner over this; tests live in pure Ruby.
    def self.build(rows, **options)
      builder = Builder.new
      yield builder if block_given?
      new(rows: rows, columns: builder.columns, **options)
    end

    attr_reader :rows, :columns, :url, :row_height, :sort, :filters, :search,
                :title, :virtualized, :viewport_height, :selectable, :rows_url
    alias_method :virtualized?, :virtualized
    alias_method :selectable?, :selectable

    def initialize(rows:, columns:, url:, total: nil, row_height: 44,
                   sort: [], filters: {}, search: nil, title: nil,
                   virtualized: false, viewport_height: 480,
                   selectable: false, rows_url: nil)
      @rows            = rows
      @columns         = columns
      @url             = url
      @total           = total
      @row_height      = row_height
      @sort            = sort
      @filters         = filters
      @search          = search
      @title           = title
      @virtualized     = virtualized
      @viewport_height = viewport_height
      @selectable      = selectable
      @rows_url        = rows_url
    end

    # The endpoint grid-window fetches row windows from. Defaults to `url`
    # for the common case where one endpoint serves both the full page and
    # row-window subrequests (it differentiates by Turbo Frame headers or
    # by the offset/limit params). Override with rows_url: when virt scroll
    # uses a dedicated endpoint.
    def rows_url
      @rows_url || @url
    end

    def total
      @total || @rows.size
    end
  end
end
