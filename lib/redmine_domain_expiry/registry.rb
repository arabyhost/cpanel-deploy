# frozen_string_literal: true

require 'net/http'

module RedmineDomainExpiry
  # Asks a domain's own registry when it expires, over RDAP, the public service that replaced WHOIS.
  class Registry
    # The list, kept by IANA, of the registry that answers for each ending.
    LIST = 'https://data.iana.org/rdap/dns.json'
    AGENT = 'redmine_domain_expiry (+https://github.com/arabyhost/redmine_domain_expiry)'

    # What a registry says about a domain that does not work or is about to be lost. The worst comes first.
    TROUBLE = {
      'delete' => ['pending delete'],
      'redemption' => ['redemption period', 'pending restore'],
      'hold' => ['client hold', 'server hold']
    }.freeze

    # note: '' when there is a date, 'unpublished', 'unknown' (no such domain), 'unreachable', or 'ending' (no such ending).
    Answer = Struct.new(:expires_on, :registrar, :trouble, :note, keyword_init: true)

    class Unreachable < StandardError; end
    class NotFound < StandardError; end

    def read(name)
      labels = name.split('.')
      server = servers[labels.last]

      if server.nil?
        # Every ending of two letters is a country's, and so are the ones here in other alphabets. Many countries, and
        # .edu, publish nothing over RDAP.
        return nothing(labels.last.match?(/\A(?:[a-z]{2}|xn--.+|edu|mil)\z/) ? 'unpublished' : 'ending')
      end

      found = nothing('unknown')
      # shop.example.co.uk: first co.uk, which is nobody's domain, then example.co.uk. Some registries answer for co.uk
      # too, without a date, so an answer like that is only taken when no longer name has one.
      (2..[labels.size, 4].min).each do |take|
        answer = get("#{server}domain/#{labels.last(take).join('.')}")
        next unless answer['objectClassName'] == 'domain'

        found = details(answer)
        break if found.expires_on
      rescue NotFound
        next
      end
      found
    rescue Unreachable
      nothing('unreachable')
    end

    private

    def nothing(note)
      Answer.new(expires_on: nil, registrar: '', trouble: '', note: note)
    end

    def details(answer)
      date = expiry(answer)
      Answer.new(expires_on: date, registrar: registrar(answer), trouble: trouble(answer), note: date ? '' : 'unpublished')
    end

    def expiry(answer)
      event = hashes(answer['events']).find {|item| item['eventAction'] == 'expiration'}
      Time.parse(event['eventDate'].to_s).utc.to_date if event
    rescue ArgumentError
      nil
    end

    def registrar(answer)
      entity = hashes(answer['entities']).find {|item| Array(item['roles']).include?('registrar')}
      card = entity && entity['vcardArray']
      line = card.is_a?(Array) && Array(card[1]).find {|item| item.is_a?(Array) && item[0] == 'fn'}
      line ? line[3].to_s.strip.first(100) : ''
    end

    def trouble(answer)
      status = Array(answer['status']).grep(String).map(&:downcase)
      TROUBLE.find {|_, words| (words & status).any?}&.first.to_s
    end

    def hashes(list)
      Array(list).grep(Hash)
    end

    # The ending and its registry's address.
    def servers
      @servers ||= hashes_of_servers(get(Redmine::Configuration['domain_expiry_registries'].presence || LIST))
    end

    def hashes_of_servers(list)
      Array(list['services']).each_with_object({}) do |(endings, addresses), all|
        addresses = Array(addresses).grep(String)
        address = addresses.find {|item| item.start_with?('https://')} || addresses.first
        Array(endings).each {|ending| all[ending.to_s.downcase] = "#{address.chomp('/')}/"} if address
      end
    end

    def get(address, hops = 4)
      raise Unreachable if hops.zero?

      uri = URI(address)
      raise Unreachable unless uri.is_a?(URI::HTTP)

      answer = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == 'https', open_timeout: 5, read_timeout: 10) do |http|
        http.get(uri.request_uri, 'Accept' => 'application/rdap+json, application/json', 'User-Agent' => AGENT)
      end

      case answer
      when Net::HTTPSuccess
        data = JSON.parse(answer.body.to_s)
        data.is_a?(Hash) ? data : raise(Unreachable)
      when Net::HTTPRedirection
        get(URI.join(address, answer['Location'].to_s).to_s, hops - 1)
      when Net::HTTPBadRequest, Net::HTTPNotFound, Net::HTTPUnprocessableEntity
        raise NotFound
      else
        raise Unreachable
      end
    rescue JSON::ParserError, URI::Error, Timeout::Error, SystemCallError, SocketError, IOError, OpenSSL::SSL::SSLError, Net::ProtocolError
      raise Unreachable
    end
  end
end
