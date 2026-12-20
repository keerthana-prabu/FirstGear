
/*
=========================================================
 FIRSTGEAR - PROGRESS NOTES BACKEND
 File: progress_notes.pb.js
 Owner: Member D

 RESPONSIBILITIES:
 1. Validate instructor permissions.
 2. Verify lesson assignment.
 3. Validate driving skill ratings.
 4. Save learner progress.
 5. Automatically update lesson status.
=========================================================
*/


// -------------------------------------------------------
// 1. FIXED DRIVING SKILLS
// -------------------------------------------------------

const REQUIRED_SKILLS = [
    "clutch control",
    "steering",
    "gear changing",
    "braking",
    "reverse parking",
    "hill start",
    "lane discipline",
    "junctions and roundabouts",
    "road signs"
];


// -------------------------------------------------------
// 2. VALIDATE PROGRESS NOTE BEFORE SAVING
// -------------------------------------------------------

onRecordCreateRequest((e) => {

    const auth = e.auth;

    if (!auth) {
        throw new ForbiddenError(
            "Please log in before submitting progress."
        );
    }

    const role = auth.getString("role");

    if (role !== "instructor" && role !== "admin") {
        throw new ForbiddenError(
            "Only instructors or administrators can submit progress."
        );
    }


    const lessonId = e.record.getString("lesson");

    if (!lessonId) {
        throw new BadRequestError(
            "Lesson ID is required."
        );
    }

    let lesson;

    try {

        lesson = $app.findRecordById(
            "lessons",
            lessonId
        );

    } catch (error) {

        throw new BadRequestError(
            "The requested lesson was not found."
        );
    }

    const instructorId = lesson.getString("instructor");

    if (!instructorId) {
        throw new BadRequestError(
            "No instructor is assigned to this lesson."
        );
    }


    let instructor;

    try {

        instructor = $app.findRecordById(
            "instructors",
            instructorId
        );

    } catch (error) {

        throw new BadRequestError(
            "Instructor record not found."
        );
    }

    if (role === "instructor") {

        const instructorUserId =
            instructor.getString("user");

        if (instructorUserId !== auth.id) {

            throw new ForbiddenError(
                "You can only submit progress for your own lessons."
            );
        }
    }

    const lessonStatus = lesson.getString("status");

    if (lessonStatus !== "booked") {

        throw new BadRequestError(
            "Only booked lessons can be completed."
        );
    }


    const skills = e.record.get("skills");

    if (
        !skills ||
        typeof skills !== "object" ||
        Array.isArray(skills)
    ) {

        throw new BadRequestError(
            "Valid skill ratings are required."
        );
    }


    for (const skill of REQUIRED_SKILLS) {

        const rating = skills[skill];

        if (
            typeof rating !== "number" ||
            !Number.isInteger(rating) ||
            rating < 1 ||
            rating > 5
        ) {

            throw new BadRequestError(
                "Invalid or missing rating for: " + skill
            );
        }
    }


    const remark = e.record.getString("remark").trim();

    if (!remark) {

        throw new BadRequestError(
            "Please enter instructor remarks."
        );
    }

    e.record.set(
        "learner",
        lesson.getString("learner")
    );

    e.record.set(
        "instructor",
        instructorId
    );


    e.next();

}, "progress_notes");



// -------------------------------------------------------
// 3. UPDATE LESSON AFTER PROGRESS IS SAVED
// -------------------------------------------------------

onRecordAfterCreateSuccess((e) => {

    //Get the lesson linked to this progress note.

    const lessonId = e.record.getString("lesson");

    if (!lessonId) {
        e.next();
        return;
    }


    //Find the lesson.

    try {

        const lesson = $app.findRecordById(
            "lessons",
            lessonId
        );


        // Update lesson status.

        lesson.set(
            "status",
            "completed"
        );


        //Save the updated lesson.

        $app.save(lesson);


        console.log(
            "[FirstGear] Lesson completed successfully: " +
            lessonId
        );

    } catch (error) {

        console.log(
            "[FirstGear] Lesson update failed: " +
            error
        );
    }


    e.next();

}, "progress_notes");
