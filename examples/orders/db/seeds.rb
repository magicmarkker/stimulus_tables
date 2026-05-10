# Seeds 250 orders with a realistic mix of statuses, totals, and timestamps.
# Idempotent: clears existing rows first so re-running gives a clean dataset.
Order.delete_all

PREFIXES = %w[
  Acme Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi
  Omicron Pi Rho Sigma Tau Upsilon Phi Chi Psi Omega Zenith Apex Quantum
  Vertex Nebula Pulsar Polar Lunar Solar Cobalt Crimson Indigo Verdant Onyx
  Sable Cinder Amber Citrine Coral Jade Ivory Maple Hawthorn Aspen Cypress
  Sequoia Granite Atlas Beacon Forge Halcyon Helix Stellar Orbit Compass
  Mariner Voyager Skyward Northwind Starboard Westgate Eastfield Highland
  Lowell Ridgeway Brookline Fairmont Maplewood Greenleaf Silverlake Goldenrod
  Bluebird Falconer Hawkridge Eaglewood Wolfgate Lyra Vega Sirius Rigel
  Capella Altair Antares Polaris Castor Pollux Spica Mira Aldebaran Bellatrix
  Procyon Canopus Triton Titan Pleiades
]

SUFFIXES = %w[
  Corp Industries LLC Inc Holdings Group Labs Studio Logistics Trading
  Capital Partners Systems Networks Dynamics Solutions Foundry Works Mfg
]

statuses = {
  "paid"    => 50,
  "open"    => 30,
  "draft"   => 15,
  "overdue" => 5
}.flat_map { |s, w| Array.new(w, s) }   # 100-element pool — pick.sample.

# Distinctish names — 200 random combinations should comfortably yield 250
# without obvious dupes.
names = Array.new(250) do
  "#{PREFIXES.sample} #{SUFFIXES.sample}"
end

emails = names.map do |name|
  slug = name.downcase.gsub(/[^a-z]+/, "")
  "billing@#{slug}.com"
end

# Power-law tilt on total: square the [0,1) random so most rows are small,
# tail extends to 500_000.
def biased_total
  r = rand ** 2
  (r * 500_000).round(2)
end

now = Time.now
puts "Seeding 250 orders..."

ActiveRecord::Base.transaction do
  250.times do |i|
    Order.create!(
      name:           names[i],
      status:         statuses.sample,
      total:          biased_total,
      customer_email: emails[i],
      placed_at:      now - rand(0..(90 * 24 * 60 * 60))
    )
  end
end

puts "Done. #{Order.count} orders created."
puts "  status breakdown: #{Order.group(:status).count}"
