class Order < ApplicationRecord
  STATUSES = %w[paid open draft overdue].freeze

  validates :name, presence: true
  validates :status, inclusion: { in: STATUSES }
  validates :total, numericality: { greater_than_or_equal_to: 0 }
end
