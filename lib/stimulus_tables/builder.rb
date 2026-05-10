module StimulusTables
  # The DSL object yielded by `grid_for(rows) do |g| ... end`.
  #
  # Collects columns (and, in later phases, bulk actions / empty state /
  # toolbar config). Held by reference, never mutated after the block returns.
  class Builder
    attr_reader :columns

    def initialize
      @columns = []
    end

    # Declares a column. Returns the appended Column so callers can capture
    # it for further configuration if needed.
    def column(name, **options)
      @columns << Column.new(name, **options)
      @columns.last
    end
  end
end
