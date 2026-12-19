/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("_pb_users_auth_")

  // update collection data
  unmarshal({
    "createRule": "@request.body.role = \"learner\"",
    "deleteRule": "@request.auth.role = \"admin\"",
    "listRule": "id = @request.auth.id || @request.auth.role = \"admin\" || @request.auth.role = \"instructor\" || (@request.auth.id != \"\" && role = \"instructor\")",
    "updateRule": "(id = @request.auth.id && @request.body.role:isset = false) || @request.auth.role = \"admin\"",
    "viewRule": "id = @request.auth.id || @request.auth.role = \"admin\" || @request.auth.role = \"instructor\" || (@request.auth.id != \"\" && role = \"instructor\")"
  }, collection)

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("_pb_users_auth_")

  // update collection data
  unmarshal({
    "createRule": "",
    "deleteRule": "id = @request.auth.id",
    "listRule": "id = @request.auth.id",
    "updateRule": "id = @request.auth.id",
    "viewRule": "id = @request.auth.id"
  }, collection)

  return app.save(collection)
})
