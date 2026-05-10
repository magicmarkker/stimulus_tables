class ApplicationController < ActionController::Base
  # Demo app — accept all hosts; allow CSRF skip for the demo conveniences
  # documented in the README. Production apps should keep CSRF on.
  protect_from_forgery with: :exception
  allow_browser versions: :modern
end
