/* © 2026 Lonrú Consulting Ltd. | Active Architecture™ Powered by Lonrú Studios™ */

// Shown on the sign-in screen so people know what HandyMate does with their
// data before they sign in. Keep this in step with what the app actually does.
export default function PrivacyNotice() {
    return (
        <div className="mt-8 text-left text-xs text-teal-200/70 leading-relaxed">
            <p>
                By signing in you agree to HandyMate using your Google name and email to create your account,
                and to your camera and microphone being used during live calls and tool scans.
            </p>
            <details className="mt-3 group">
                <summary className="cursor-pointer font-semibold text-teal-300 hover:text-teal-200 select-none">
                    How HandyMate uses your data
                </summary>
                <ul className="mt-3 space-y-2 list-disc pl-4">
                    <li>
                        <span className="font-semibold text-teal-100">Live calls.</span> Video and audio from your
                        camera and microphone are sent to Google&apos;s Gemini AI service to generate HandyMate&apos;s
                        replies. HandyMate does not keep the recordings.
                    </li>
                    <li>
                        <span className="font-semibold text-teal-100">Project summaries.</span> A written transcript
                        of each call is turned into a short summary and step list, which is saved to your account so
                        you can pick a job back up. You can delete any project from your list.
                    </li>
                    <li>
                        <span className="font-semibold text-teal-100">Your toolbox.</span> Your experience level and
                        tool list are saved to your account. Photos you take for a tool scan are sent to Gemini to
                        identify the tools and are not kept.
                    </li>
                    <li>
                        <span className="font-semibold text-teal-100">Usage.</span> We record how many calls, scans
                        and summaries each account uses per day, with the account email, to apply fair-use limits and
                        understand how HandyMate is used.
                    </li>
                    <li>
                        <span className="font-semibold text-teal-100">Where it is stored.</span> Accounts and saved
                        data are held in Google Firebase. Google processes call and scan content under its own terms.
                    </li>
                    <li>
                        <span className="font-semibold text-teal-100">Safety.</span> HandyMate gives general DIY
                        guidance. Do not point the camera at other people or at anything private, and use a qualified
                        professional for gas, mains electrical and structural work.
                    </li>
                </ul>
                <p className="mt-3">
                    HandyMate is operated by Lonrú Consulting Ltd. We do not sell your data or use it for advertising.
                </p>
            </details>
        </div>
    );
}
