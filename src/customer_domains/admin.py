from django.contrib import admin, messages
from django.utils.html import format_html, format_html_join
from django.utils.translation import gettext_lazy as _

from customer_domains.dns import DNSUnavailable


class CustomerDomainAdmin(admin.ModelAdmin):
    """Register your model with it, or inherit from it: `admin.site.register(ShopDomain, CustomerDomainAdmin)`."""

    list_display = ["readable_name", "connected", "checked_at", "what_is_missing"]
    search_fields = ["name"]
    readonly_fields = ["connected_at", "checked_at", "what_is_missing", "dns_records"]
    actions = ["check_now"]

    @admin.display(description=_("domain"), ordering="name")
    def readable_name(self, domain):
        return domain.readable_name

    @admin.display(description=_("connected"), boolean=True, ordering="connected_at")
    def connected(self, domain):
        return domain.is_connected

    @admin.display(description=_("what is missing"))
    def what_is_missing(self, domain):
        return format_html_join("", "<div>{}</div>", ((text,) for text in domain.messages)) or "-"

    @admin.display(description=_("DNS records"))
    def dns_records(self, domain):
        rows = format_html_join(
            "",
            '<tr><td>{}</td><td dir="ltr">{}</td><td dir="ltr"><code>{}</code></td><td>{}</td></tr>',
            ((r["type"], r["host"], r["value"], "✓" if r["ok"] else "✗") for r in domain.records),
        )
        return format_html("<table>{}</table>", rows) if rows else "-"

    @admin.action(description=_("Check the DNS now"))
    def check_now(self, request, queryset):
        for domain in queryset:
            try:
                connected = domain.check_dns()
            except DNSUnavailable:
                self.message_user(request, _("The DNS did not answer. Try again in a minute."), messages.ERROR)
                return
            text = " ".join(domain.messages) or _("%(name)s is connected.") % {"name": domain.readable_name}
            fine = connected and not domain.problems
            self.message_user(request, text, messages.SUCCESS if fine else messages.WARNING)
