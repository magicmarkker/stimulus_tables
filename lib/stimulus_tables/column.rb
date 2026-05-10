require "active_support/core_ext/string/inflections"

module StimulusTables
  # Value object describing one column on a grid.
  #
  # Constructed by the `Builder` DSL via `g.column :name, **options`.
  # Read by the renderer; never mutated after construction.
  #
  # The full option surface is the `option` / `predicate` block below — it's
  # the column DSL spec, in code.
  class Column
    class << self
      # Declares an option reader returning the option value (or `default`).
      private def option(name, default: nil)
        define_method(name) { @options.fetch(name, default) }
      end

      # Declares a boolean predicate reader `name?` coerced to `true` / `false`.
      # `key:` lets the predicate read a different option (e.g. `filterable?` ↦ `:filter`).
      private def predicate(name, default: false, key: name)
        define_method("#{name}?") { !!@options.fetch(key, default) }
      end
    end

    # ── Option surface ─────────────────────────────────────────────
    option :align,     default: :left
    option :width
    option :min_width
    option :format
    option :component
    option :partial
    option :filter            # nil | Symbol | Hash; predicate :filterable? mirrors truthiness
    option :cell_edit_url
    option :cell_edit_trigger, default: :dblclick

    predicate :sortable
    predicate :resizable, default: true
    predicate :editable
    predicate :filterable, key: :filter
    # ───────────────────────────────────────────────────────────────

    attr_reader :name

    def initialize(name, **options)
      @name = name
      @options = options
    end

    # `header` has a derived default (humanized name) that depends on instance
    # state, so it stays bespoke rather than going through the option macro.
    def header
      @options[:header] || @name.to_s.humanize
    end

    # Extracts this column's value from a row by sending its name.
    # Defers to the row — no rescue. If a column declares a field its row
    # doesn't provide, that's a bug worth surfacing.
    def value_for(row)
      row.public_send(@name)
    end
  end
end
