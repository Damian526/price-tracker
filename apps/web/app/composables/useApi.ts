import { PriceTrackerApiClient } from '@price-tracker/api-client'

export const useApi = () => {
  const config = useRuntimeConfig()
  return new PriceTrackerApiClient(config.public.apiBase as string)
}
