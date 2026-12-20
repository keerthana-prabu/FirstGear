
/*
=========================================================
RESPONSIBILITIES:
 1. Validate vehicle log entries.
 2. Record fuel, service and repair expenses.
 3. Record vehicle issues.
 4. Validate traffic fine records.
 5. Identify instructor and learner from historical
    vehicle assignments.
=========================================================
*/


// -------------------------------------------------------
// 1. ALLOWED VEHICLE LOG TYPES
// -------------------------------------------------------

const VEHICLE_LOG_TYPES = [
    "fuel",
    "service",
    "repair",
    "fine",
    "issue"
];


// -------------------------------------------------------
// 2. HELPER: FIND HISTORICAL VEHICLE ASSIGNMENT
// -------------------------------------------------------

function findVehicleAssignment(vehicleId, incidentDate) {

    /*
      Expected vehicle_assignments fields:

      vehicle    -> relation to vehicles
      instructor -> relation to instructors
      learner    -> relation to learners
      start_at   -> assignment start datetime
      end_at     -> assignment end datetime

      An empty end_at means the assignment is still active.
    */

    const date = new Date(incidentDate);

    if (isNaN(date.getTime())) {
        throw new BadRequestError(
            "Invalid incident date."
        );
    }

    const incidentISO = date.toISOString();

    try {

        const assignment = $app.findFirstRecordByFilter(
            "vehicle_assignments",
            "vehicle = {:vehicle} && start_at <= {:incident} && (end_at = '' || end_at >= {:incident})",
            {
                vehicle: vehicleId,
                incident: incidentISO
            }
        );

        return assignment;

    } catch (error) {

        throw new BadRequestError(
            "No historical vehicle assignment was found for this incident."
        );
    }
}



// -------------------------------------------------------
// 3. VALIDATE VEHICLE LOG BEFORE SAVING
// -------------------------------------------------------

onRecordCreateRequest((e) => {

    // STEP 1: Verify authentication.

    const auth = e.auth;

    if (!auth) {
        throw new ForbiddenError(
            "Please log in before creating a vehicle log."
        );
    }


    // STEP 2: Check user role.

    const role = auth.getString("role");

    const allowedRoles = [
        "admin",
        "fleet_manager",
        "instructor"
    ];

    if (!allowedRoles.includes(role)) {
        throw new ForbiddenError(
            "You are not allowed to create vehicle logs."
        );
    }


    // STEP 3: Read log type.

    const logType = e.record.getString("log_type");

    if (!VEHICLE_LOG_TYPES.includes(logType)) {
        throw new BadRequestError(
            "Invalid vehicle log type."
        );
    }


    // STEP 4: Read vehicle ID.

    const vehicleId = e.record.getString("vehicle");

    if (!vehicleId) {
        throw new BadRequestError(
            "Vehicle ID is required."
        );
    }


    // STEP 5: Verify vehicle exists.

    let vehicle;

    try {

        vehicle = $app.findRecordById(
            "vehicles",
            vehicleId
        );

    } catch (error) {

        throw new BadRequestError(
            "Vehicle record not found."
        );
    }


    // STEP 6: Validate description.

    const description =
        e.record.getString("description").trim();

    if (!description) {
        throw new BadRequestError(
            "Vehicle log description is required."
        );
    }


    // STEP 7: Validate expense amount.

    const amount = e.record.get("amount");

    if (
        amount !== null &&
        amount !== undefined &&
        amount !== ""
    ) {

        if (
            typeof amount !== "number" ||
            !isFinite(amount) ||
            amount < 0
        ) {
            throw new BadRequestError(
                "Enter a valid non-negative amount."
            );
        }
    }


    // STEP 8: Restrict instructor permissions.

    // Instructors can report vehicle issues.
    // Administrative users manage financial records.

    if (

        role === "instructor" &&
        logType !== "issue"
    ) {
        throw new ForbiddenError(
            "Instructors can only report vehicle issues."
        );
    }


    // STEP 9: Fine-specific validation.

    if (logType === "fine") {

        // Only administrators/fleet managers can register fines.
        if (
            role !== "admin" &&
            role !== "fleet_manager"
        ) {
            throw new ForbiddenError(
                "Only authorised vehicle managers can record fines."
            );
        }

        const incidentDate =
            e.record.getString("incident_at");

        if (!incidentDate) {
            throw new BadRequestError(
                "Fine incident date and time are required."
            );
        }

        if (
            typeof amount !== "number" ||
            !isFinite(amount) ||
            amount <= 0
        ) {
            throw new BadRequestError(
                "A traffic fine must have a positive amount."
            );
        }

        // Find who was assigned to the vehicle
        // when the fine actually occurred.

        const assignment = findVehicleAssignment(
            vehicleId,
            incidentDate
        );

        const assignedInstructor =
            assignment.getString("instructor");

        const assignedLearner =
            assignment.getString("learner");

        if (!assignedInstructor) {
            throw new BadRequestError(
                "The historical assignment has no instructor."
            );
        }

        // Store attribution from the historical assignment.
        // Never trust these IDs from the frontend.

        e.record.set(
            "instructor",
            assignedInstructor
        );

        e.record.set(
            "learner",
            assignedLearner
        );
    }


    // STEP 10: Save creator identity.

    e.record.set(
        "created_by",
        auth.id
    );


    // STEP 11: Continue PocketBase creation.

    e.next();

}, "vehicle_logs");



// -------------------------------------------------------
// 4. LOG SUCCESSFUL VEHICLE RECORD CREATION
// -------------------------------------------------------

onRecordAfterCreateSuccess((e) => {

    const logType =
        e.record.getString("log_type");

    const vehicleId =
        e.record.getString("vehicle");

    console.log(
        "[FirstGear] Vehicle log created."
    );

    console.log(
        "Vehicle: " + vehicleId
    );

    console.log(
        "Log type: " + logType
    );

    if (logType === "fine") {

        console.log(
            "Fine attributed to instructor: " +
            e.record.getString("instructor")
        );

        console.log(
            "Fine attributed to learner: " +
            e.record.getString("learner")
        );
    }

    e.next();

}, "vehicle_logs");
