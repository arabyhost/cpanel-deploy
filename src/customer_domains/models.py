import secrets

from django.core.cache import cache
from django.db import models, router, transaction
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from customer_domains import conf, signals
from customer_domains.compare import compare
from customer_domains.fields import DomainField
from customer_domains.messages import say
from customer_domains.names import BadName, clean_name, readable_name


def new_proof():
    return secrets.token_hex(16)


def cache_key(name):
    return f"customer_domains:{name}"


def plain(name):
    try:
        return clean_name(name)
    except BadName:
        return name


class CustomerDomainQuerySet(models.QuerySet):
    def connected(self):
        return self.filter(connected_at__isnull=False)

    def update(self, **values):
        if "name" in values:
            values = {**values, "connected_at": None, "failing_since": None}
        return super().update(**values)

    def serving(self, host):
        """The connected domain behind a host name, or None. Remembered for CACHE_SECONDS, also when there is none."""
        try:
            name = clean_name(host)
        except BadName:
            return None
        key, nothing = cache_key(name), "-"
        pk = cache.get(key)
        if pk is None:
            pk = self.connected().filter(name=name).values_list("pk", flat=True).first() or nothing
            cache.set(key, pk, conf.option("CACHE_SECONDS"))
        return None if pk == nothing else self.connected().filter(pk=pk, name=name).first()


class CustomerDomain(models.Model):
    """Inherit from it and add the customer: `shop = models.ForeignKey(Shop, on_delete=models.CASCADE)`."""

    name = DomainField(_("domain"))
    proof = models.CharField(max_length=32, default=new_proof, editable=False)
    records = models.JSONField(default=list, editable=False)
    problems = models.JSONField(default=list, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    checked_at = models.DateTimeField(_("checked"), null=True, editable=False)
    connected_at = models.DateTimeField(_("connected"), null=True, editable=False)
    failing_since = models.DateTimeField(null=True, editable=False)

    objects = CustomerDomainQuerySet.as_manager()

    class Meta:
        abstract = True
        verbose_name = _("customer domain")
        verbose_name_plural = _("customer domains")
        constraints = [
            # Several customers may type the same domain. Only the one who proves it gets it.
            models.UniqueConstraint(
                fields=["name"],
                condition=models.Q(connected_at__isnull=False),
                name="%(app_label)s_%(class)s_connected_once",
            )
        ]

    def __str__(self):
        return self.readable_name

    @property
    def readable_name(self):
        return readable_name(self.name)

    @property
    def is_connected(self):
        return self.connected_at is not None

    @property
    def messages(self):
        """What is wrong, in the language of the page that shows it."""
        return [say(p["code"], name=self.readable_name, found=p.get("found", ())) for p in self.problems]

    def check_dns(self):
        """Asks the DNS, keeps the answer, and connects the domain when nothing is missing. Returns `is_connected`."""
        self.name = clean_name(self.name)
        if not self._state.adding and self._stored_name() not in (None, self.name):
            self.save()  # so that a new name is never checked with what was proved for the old one
        found = compare(
            self.name,
            target=next(iter(conf.names("TARGET")), ""),
            addresses=conf.option("ADDRESSES"),
            # Proved once is enough: customers tidy up their DNS, and the domain still leads here.
            proof="" if self.is_connected else self.proof,
            label=conf.option("PROOF_LABEL"),
            authorities=conf.names("CERTIFICATE_AUTHORITY"),
            resolvers=conf.option("RESOLVERS"),
            timeout=conf.option("TIMEOUT"),
        )
        now = timezone.now()
        self.records, self.problems, self.checked_at = found.records, found.problems, now
        if not found.problems:
            self._connect(now)
        elif self.is_connected and not self.failing_since:
            self.failing_since = now
            self.save()
            signals.domain_failing.send(type(self), domain=self)
        elif self.is_connected and now - self.failing_since >= conf.option("RELEASE_AFTER"):
            self.release()
        else:
            self.save()
        return self.is_connected

    def _connect(self, now):
        was_connected, self.failing_since = self.is_connected, None
        if was_connected:
            self.save()
            return
        with transaction.atomic():
            # The proof is new, so whoever had the domain before no longer controls it.
            for before in type(self).objects.connected().filter(name=self.name).exclude(pk=self.pk):
                before.release()
            self.connected_at = now
            self.save()
        if not self.is_connected:
            return  # somebody gave the row another name while the DNS was asked
        cache.delete(cache_key(self.name))
        signals.domain_connected.send(type(self), domain=self)

    def release(self):
        """Stops serving the domain. Connecting it again needs a new proof."""
        self.connected_at = self.failing_since = None
        self.proof = new_proof()
        self.save()
        cache.delete(cache_key(self.name))
        signals.domain_released.send(type(self), domain=self)

    def save(self, *args, **options):
        """Another name is another domain: what was proved for the old one says nothing about it."""
        # Django 5.2 still takes these without their names.
        options.update(zip(("force_insert", "force_update", "using", "update_fields"), args, strict=False))
        fields, before = options.get("update_fields"), None
        if not self._state.adding and (fields is None or "name" in fields):
            before = self._stored_name(options.get("using"))
        renamed = before is not None and before != plain(self.name)
        if renamed:
            self.connected_at = self.failing_since = self.checked_at = None
            self.records, self.problems, self.proof = [], [], new_proof()
            if fields is not None:
                started = ("connected_at", "failing_since", "checked_at", "records", "problems", "proof")
                options["update_fields"] = {*fields, *started}
        super().save(**options)
        if renamed:
            cache.delete(cache_key(before))

    def _stored_name(self, using=None):
        rows = type(self)._base_manager.using(using or router.db_for_write(type(self), instance=self))
        return rows.filter(pk=self.pk).values_list("name", flat=True).first()

    def delete(self, *args, **options):
        cache.delete(cache_key(self.name))
        return super().delete(*args, **options)
