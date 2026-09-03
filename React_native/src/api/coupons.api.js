import client from './client'

export const getAvailableCouponsRequest = () => client.get('/client/coupons/available')
