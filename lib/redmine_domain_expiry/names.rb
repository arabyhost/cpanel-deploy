# frozen_string_literal: true

module RedmineDomainExpiry
  # The domain names in a text, in the form registries know: lower case, and "xn--…" for letters outside a to z.
  module Names
    LABEL = /[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}\u200C-]{0,61}[\p{L}\p{M}\p{N}])?/
    # Not the name in an email address, and not "page.html" in "example.com/page.html".
    NAME = %r{(?<![\p{L}\p{M}\p{N}@./_-])(?:https?://)?((?:#{LABEL}\.)+#{LABEL})(?![\p{L}\p{M}\p{N}@_-])}i
    # The last part has a letter in it, unlike "1.2.60" and "192.0.2.1".
    ENDING = /\A(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})\z/

    # "Renew https://Example.com/shop" gives "example.com".
    def self.all(text)
      text.to_s.scan(NAME).filter_map {|(name)| ascii(name)}.uniq
    end

    def self.ascii(name)
      name = Addressable::IDNA.to_ascii(name.unicode_normalize(:nfc).downcase).to_s
      labels = name.split('.')
      name if labels.last.match?(ENDING) && labels.all? {|label| label.match?(/\A[a-z0-9-]{1,63}\z/)} && name.length <= 253
    rescue StandardError
      nil
    end

    def self.readable(name)
      Addressable::IDNA.to_unicode(name).to_s
    rescue StandardError
      name
    end

    private_class_method :ascii
  end
end
