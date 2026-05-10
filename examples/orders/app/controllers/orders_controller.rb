class OrdersController < ApplicationController
  include StimulusTables::ControllerHelpers

  PER_PAGE = 50

  def index
    # Note: StimulusTables::Query treats `params[:filters]` strictly as a Hash;
    # ActionController::Parameters fails its `is_a?(Hash)` check. `to_unsafe_h`
    # gives the parser a real Hash so nested filter params round-trip.
    scope = grid_query(
      Order.all,
      params:          params.to_unsafe_h,
      allowed_sorts:   %i[name total placed_at status],
      allowed_filters: %i[name status total placed_at],
      search_with:     ->(s, q) { s.where("name LIKE ?", "%#{q}%") }
    )

    @grid_query = current_grid_query
    @total      = scope.except(:limit, :offset).count

    # grid-window asks for row windows by including `offset` in the query.
    # Detect and serve only row HTML (no layout) so the controller can graft
    # it into the rows render layer. Each row's `index` is its absolute
    # position in the dataset so transform: translateY computes correctly.
    if window_request?
      offset = params[:offset].to_i
      limit  = (params[:limit] || PER_PAGE).to_i
      rows   = scope.offset(offset).limit(limit).to_a

      # virtualized: true so the row partial emits transform: translateY
      grid = StimulusTables::Grid.build(rows, total: @total, virtualized: true,
                                        **demo_grid_options) do |g|
        configure_columns(g)
      end

      html = rows.each_with_index.map { |row, i|
        render_to_string(partial: "stimulus_tables/row",
                         locals: { grid: grid, row: row, index: offset + i })
      }.join.html_safe

      render html: html, layout: false
    else
      @orders = scope.limit(PER_PAGE)
    end
  end

  def update
    @order = Order.find(params[:id])

    if @order.update(order_params)
      # Re-render just the row partial — stimulus-tables ships the canonical
      # _row.html.erb wire format under app/views/stimulus_tables/.
      grid = StimulusTables::Grid.build([@order], **demo_grid_options) do |g|
        configure_columns(g)
      end

      render partial: "stimulus_tables/row",
             locals: { grid: grid, row: @order, index: 0 }
    else
      render json: { errors: @order.errors }, status: :unprocessable_entity
    end
  end

  def bulk_destroy
    ids = Array(params[:ids])
    count = Order.where(id: ids).delete_all
    redirect_to orders_path, notice: "Deleted #{count} order#{"s" if count != 1}."
  end

  private

  def order_params
    # Inline edit posts a single field at a time. Whitelist them all.
    params.permit(:name, :status, :total, :customer_email, :placed_at)
  end

  def virtualized?
    params[:virt].in?(%w[1 true on])
  end

  # grid-window includes `offset=...&limit=...` when fetching a row window.
  # Distinguish this from "user landing on /orders".
  def window_request?
    params[:offset].present?
  end

  def demo_grid_options
    {
      url:   orders_path,
      title: "Orders"
    }
  end

  # Shared column config — used by the index view and the update endpoint
  # so the row partial renders identically in both. (`grid_for` and
  # `Grid.build` both yield a Builder.)
  def configure_columns(g)
    g.column :name,           sortable: true, filter: :text, editable: true,
                              cell_edit_url: ->(row) { order_path(row) }
    g.column :status,         filter: :select, editable: true,
                              partial: "orders/status_badge",
                              cell_edit_url: ->(row) { order_path(row) }
    g.column :total,          format: :money, align: :right, sortable: true,
                              editable: true, filter: :number,
                              cell_edit_url: ->(row) { order_path(row) }
    g.column :customer_email, header: "Customer"
    g.column :placed_at,      format: :datetime, sortable: true, filter: :date
  end
  helper_method :configure_columns
end
