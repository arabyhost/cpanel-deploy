import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  domainExpiry?: {
    /** How many days before the last day the owners are told. Default: [30, 14, 7, 1] */
    daysBefore?: number[];
    /** The annotation that holds the domain names of an entity. Default: arabyhost.com/domain */
    annotation?: string;
    /** When the registries are asked. Default: once a day */
    schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
    /** Another copy of IANA's list of registries, https://data.iana.org/rdap/dns.json */
    registryList?: string;
  };
}
