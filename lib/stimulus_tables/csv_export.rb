require "csv"

module StimulusTables
  # Turns a {Grid} into a CSV string (or streams it line-by-line).
  #
  # Pure module function — no instance state, no class to hold state.
  # Two entry points:
  #
  #   StimulusTables::CsvExport.call(grid, **options)
  #     # => String, the full CSV
  #
  #   StimulusTables::CsvExport.each_row(grid, **options) { |line| ... }
  #     # yields each CSV line (header + body) as a String with trailing "\n"
  #
  # `.call` is implemented over `.each_row`, so callers who need streaming
  # (ActionController::Live, writing to a file without buffering) can use
  # `each_row` directly.
  #
  # Options:
  #   :headers        — include header row (default: true)
  #   :format_values  — when true, apply column.format before emitting
  #                     (e.g. :money → "1240.50"). When false (default),
  #                     emit the raw value via to_s. Spreadsheet consumers
  #                     apply currency/date formatting themselves; raw values
  #                     are typically the better default for round-tripping.
  #   :columns        — array of column NAMES (Symbols) to export. Filters
  #                     grid.columns to those names, in the requested order.
  #                     Defaults to all of grid.columns.
  module CsvExport
    DEFAULTS = {headers: true, format_values: false, columns: nil}.freeze

    class << self
      # Returns the full CSV as a single String.
      def call(grid, **options)
        each_row(grid, **options).to_a.join
      end

      # Yields each CSV line (with trailing "\n") to the block.
      # Returns an Enumerator if no block is given.
      def each_row(grid, **options)
        return to_enum(:each_row, grid, **options) unless block_given?

        opts    = DEFAULTS.merge(options)
        columns = select_columns(grid, opts[:columns])

        yield CSV.generate_line(columns.map(&:header)) if opts[:headers]

        grid.rows.each do |row|
          cells = columns.map { |c| cell_for(c, row, format_values: opts[:format_values]) }
          yield CSV.generate_line(cells)
        end
      end

      private

      # Filters grid.columns to the requested names (in the requested order).
      # `nil` (the default) means "all columns, in grid order".
      def select_columns(grid, names)
        return grid.columns if names.nil?

        by_name = grid.columns.each_with_object({}) { |c, h| h[c.name] = c }
        names.map { |n| by_name.fetch(n) }
      end

      # Returns the cell payload to hand to CSV.generate_line. We hand back
      # `nil` (not "") for missing values: CSV emits unquoted-empty for nil
      # but `""` (with quotes) for an empty string, and an unquoted empty is
      # the universal "no value" CSV idiom.
      def cell_for(column, row, format_values:)
        value = column.value_for(row)
        return nil if value.nil?
        return format_value(column.format, value) if format_values && column.format

        value.to_s
      end

      # Format dispatch. Deliberately small for v1 — only :money matters today
      # (the design.md format set is :money / :datetime / :percent). Unknown
      # formats fall through to to_s rather than raising; the visible HTML grid
      # is the source of truth for new format types, the CSV exporter follows.
      #
      # Note: this DIVERGES from {ViewHelpers#format_cell_value} on purpose.
      # The HTML grid renders human-friendly strings ("$1,240.50",
      # "May 9, 2026 · 14:32", "12.5%"). CSV is for round-tripping into
      # spreadsheets, which prefer raw machine values: plain "1240.50" for
      # money, ISO date/time via to_s, raw "0.125" for percentage. Don't
      # collapse these two — they answer different questions.
      def format_value(format, value)
        case format
        when :money
          format("%.2f", value)
        else
          value.to_s
        end
      end
    end
  end
end
