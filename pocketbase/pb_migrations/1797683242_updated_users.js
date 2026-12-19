/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("_pb_users_auth_")

  // update collection data
  unmarshal({
    "listRule": "id = @request.auth.id || @request.auth.role = \"admin\" || @request.auth.role = \"instructor\"",
    "viewRule": "id = @request.auth.id || @request.auth.role = \"admin\" || @request.auth.role = \"instructor\""
  }, collection)

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("_pb_users_auth_")

  // update collection data
  unmarshal({
    "listRule": "id = @request.auth.id || @request.auth.role = \"admin\" || @request.auth.role = \"instructor\" || (@request.auth.id != \"\" && role = \"instructor\")",
    "viewRule": "id = @request.auth.id || @request.auth.role = \"admin\" || @request.auth.role = \"instructor\" || (@request.auth.id != \"\" && role = \"instructor\")"
  }, collection)

  return app.save(collection)
})
