import client from './client'

export const suggestLocationRequest = data => client.post('/client/suggest-location', data)
