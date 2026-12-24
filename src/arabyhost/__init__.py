"""Client of the ArabyHost domain reseller API: https://arabyhost.com/en/domain-reseller/docs/"""

from .domains import DomainReseller, DomainResellerError
from .version import VERSION as __version__

__all__ = ["DomainReseller", "DomainResellerError", "__version__"]
