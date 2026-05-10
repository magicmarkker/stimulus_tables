class CreateOrders < ActiveRecord::Migration[8.0]
  def change
    create_table :orders do |t|
      t.string  :name,           null: false
      t.string  :status,         null: false, default: "draft"
      t.decimal :total,          precision: 10, scale: 2, null: false, default: 0
      t.string  :customer_email
      t.datetime :placed_at

      t.timestamps
    end

    add_index :orders, :status
    add_index :orders, :placed_at
    add_index :orders, :name
  end
end
